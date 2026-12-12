// Static deployment configuration for Converse.js (/) and the Account Portal (/account/).
// Leave defaultWsUrl and authBridgeUrl empty on a single-VPS Caddy deployment:
//   - WebSocket defaults to wss://<current-host>/xmpp-websocket
//   - Auth bridge defaults to <current-origin>/auth
//
// For split hosting (e.g. GitHub Pages + Prosody/auth-bridge on a separate VPS), set:
//   defaultWsUrl: 'wss://chat.example.com/xmpp-websocket',
//   authBridgeUrl: 'https://chat.example.com/auth',
//   defaultDomain: 'chat.example.com',
//   mucDomain: 'conference.chat.example.com',
//   defaultRoom: 'general@conference.chat.example.com',
//   lockDomain: true,
//
// Public Firebase Web SDK config (safe to expose client-side; NEVER place FIREBASE_SA_JSON
// or RESEND_API_KEY in this file):
//   firebase: {
//     apiKey: '...',
//     authDomain: 'your-project.firebaseapp.com',
//     projectId: 'your-project',
//     appId: '1:...:web:...',
//   },
window.XMPP_CONFIG = {
  defaultWsUrl: '',
  authBridgeUrl: '',
  defaultDomain: '',
  mucDomain: '',
  defaultRoom: '',
  lockDomain: false,
  theme: 'classic',
  turnstileSiteKey: '',
  firebase: null,
};
