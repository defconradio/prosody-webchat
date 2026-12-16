-- Minimal internal HTTP provisioning module for auth-bridge.
-- Bind Prosody's HTTP port ONLY to the private Docker bridge network (xmpp_net)
-- and never proxy /internal_provision/* in Caddy.
--
-- Routes (Host header must match VirtualHost domain):
--   POST   /internal_provision/users/<username>           { "password": "..." }
--   PUT    /internal_provision/users/<username>/password  { "password": "..." }
--   DELETE /internal_provision/users/<username>

local usermanager = require "core.usermanager";
local storagemanager = require "core.storagemanager";
local hashes = require "util.hashes";
local json = require "util.json";

local host = module.host;
local expected_token = module:get_option_string("internal_provision_token", "");

local JSON_TYPE = "application/json";

local function json_response(response, status_code, payload)
	response.status_code = status_code;
	response.headers.content_type = JSON_TYPE;
	response.headers.cache_control = "no-store";
	return json.encode(payload);
end

local function is_authorized(request)
	-- Fail closed if token is unset or weaker than 32 characters.
	if type(expected_token) ~= "string" or #expected_token < 32 then
		return nil, 503;
	end
	local header = request.headers.authorization;
	if type(header) ~= "string" then
		return false, 401;
	end
	local scheme, provided = header:match("^(%S+)%s+(.+)$");
	if scheme ~= "Bearer" or type(provided) ~= "string" or #provided ~= #expected_token then
		return false, 401;
	end
	if not hashes.equals(provided, expected_token) then
		return false, 401;
	end
	return true, 200;
end

local function is_valid_username(username)
	if type(username) ~= "string" then
		return false;
	end
	local len = #username;
	if len < 3 or len > 32 then
		return false;
	end
	return username:match("^[a-z0-9][a-z0-9._%-]*[a-z0-9]$") ~= nil;
end

local function read_password(request)
	local ct = (request.headers.content_type or ""):lower();
	if ct:sub(1, #JSON_TYPE) ~= JSON_TYPE then
		return nil, "Content-Type must be application/json";
	end
	if type(request.body) ~= "string" or #request.body == 0 or #request.body > 4096 then
		return nil, "Invalid request body";
	end
	local data = json.decode(request.body);
	if type(data) ~= "table" or type(data.password) ~= "string" then
		return nil, "Missing password field";
	end
	local pw = data.password;
	if #pw < 16 or #pw > 256 then
		return nil, "Password length must be between 16 and 256 characters";
	end
	return pw, nil;
end

local function disconnect_user_sessions(username)
	local host_obj = prosody.hosts[host];
	if not host_obj or not host_obj.sessions then
		return 0;
	end
	local bare_session = host_obj.sessions[username];
	if not bare_session or not bare_session.sessions then
		return 0;
	end
	local targets = {};
	for _, session in pairs(bare_session.sessions) do
		targets[#targets + 1] = session;
	end
	for _, session in ipairs(targets) do
		session:close({ condition = "not-authorized", text = "Account revoked" });
	end
	return #targets;
end

local function handle_user_route(event, tail)
	local ok_auth, auth_status = is_authorized(event.request);
	if not ok_auth then
		if auth_status == 503 then
			return json_response(event.response, 503, { error = "Provisioning token not configured" });
		end
		event.response.headers.www_authenticate = 'Bearer realm="internal_provision"';
		return json_response(event.response, 401, { error = "Unauthorized" });
	end

	local method = event.request.method;
	local username = tail;
	local subresource = nil;
	local base, rest = tail:match("^([^/]+)/(.+)$");
	if base then
		username = base;
		subresource = rest;
	end

	if not is_valid_username(username) then
		return json_response(event.response, 400, { error = "Invalid username" });
	end

	if method == "POST" and subresource == nil then
		local password, pw_err = read_password(event.request);
		if not password then
			return json_response(event.response, 400, { error = pw_err });
		end
		if usermanager.user_exists(username, host) then
			return json_response(event.response, 409, { error = "User already exists" });
		end
		local created, err = usermanager.create_user(username, password, host);
		if not created then
			module:log("error", "Failed to create user %s@%s: %s", username, host, tostring(err));
			return json_response(event.response, 500, { error = "Failed to create user" });
		end
		module:log("info", "Provisioned an XMPP account");
		return json_response(event.response, 201, { jid = username .. "@" .. host, created = true });
	end

	if method == "PUT" and subresource == "password" then
		local password, pw_err = read_password(event.request);
		if not password then
			return json_response(event.response, 400, { error = pw_err });
		end
		if not usermanager.user_exists(username, host) then
			return json_response(event.response, 404, { error = "User not found" });
		end
		local updated, err = usermanager.set_password(username, password, host, nil);
		if not updated then
			module:log("error", "Failed to rotate password for %s@%s: %s", username, host, tostring(err));
			return json_response(event.response, 500, { error = "Failed to update password" });
		end
		local disconnected = disconnect_user_sessions(username);
		module:log("info", "Rotated an XMPP password (disconnected %d sessions)", disconnected);
		return json_response(event.response, 200, { jid = username .. "@" .. host, rotated = true, disconnected = disconnected });
	end

	if method == "DELETE" and subresource == nil then
		local disconnected = disconnect_user_sessions(username);
		if not usermanager.user_exists(username, host) then
			local purged, purge_err = storagemanager.purge(username, host);
			if not purged then
				module:log("error", "Failed to purge residual XMPP user stores: %s", tostring(purge_err));
				return json_response(event.response, 500, { error = "Failed to purge user stores", disconnected = disconnected });
			end
			module:log("info", "Purged residual XMPP user stores (disconnected %d sessions)", disconnected);
			return json_response(event.response, 404, { error = "User not found", disconnected = disconnected });
		end
		local deleted, err = usermanager.delete_user(username, host);
		if not deleted then
			module:log("error", "Failed to delete user %s@%s: %s", username, host, tostring(err));
			return json_response(event.response, 500, { error = "Failed to delete user" });
		end
		module:log("info", "Deleted an XMPP account (disconnected %d sessions)", disconnected);
		return json_response(event.response, 200, { jid = username .. "@" .. host, deleted = true, disconnected = disconnected });
	end

	return json_response(event.response, 405, { error = "Method not allowed" });
end

module:provides("http", {
	default_path = "/internal_provision";
	route = {
		["POST /users/*"] = handle_user_route;
		["PUT /users/*"] = handle_user_route;
		["DELETE /users/*"] = handle_user_route;
	};
});
