// Optional static deployment override for Converse.js.
// Leave defaultWsUrl empty when hosting web/ on the same VPS behind Caddy:
// the client connects to wss://<current-host>/xmpp-websocket automatically.
//
// For split hosting (e.g. GitHub Pages + Prosody on a separate VPS), set:
//   defaultWsUrl: 'wss://chat.example.com/xmpp-websocket',
//   defaultDomain: 'chat.example.com',
//   mucDomain: 'conference.chat.example.com',
//   defaultRoom: 'general@conference.chat.example.com',
//   lockDomain: true,
window.XMPP_CONFIG = {
  defaultWsUrl: '',
  defaultDomain: '',
  mucDomain: '',
  defaultRoom: '',
  lockDomain: false,
  theme: 'classic',
};
