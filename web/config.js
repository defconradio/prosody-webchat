// Optional static deployment override.
// Leave defaultWsUrl empty when hosting web/ on the same VPS behind Caddy:
// the client connects to wss://<current-host>/xmpp-websocket automatically.
//
// For split hosting (e.g. GitHub Pages + Prosody on a separate VPS), set:
//   defaultWsUrl: 'wss://chat.example.com/xmpp-websocket',
//   defaultDomain: 'chat.example.com',
//   defaultRoom: 'general@conference.chat.example.com',
window.XMPP_CONFIG = {
  defaultWsUrl: '',
  defaultDomain: '',
  defaultRoom: '',
};
