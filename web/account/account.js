import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  doc,
  getDoc,
  getFirestore,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import { HANDOFF_STORAGE_KEY, resolveAuthBridgeUrl } from '../bootstrap.js';

const cfg = window.XMPP_CONFIG || {};
const el = (id) => document.getElementById(id);

const statusBanner = el('statusBanner');
const configMissingSection = el('configMissingSection');
const signedOutSection = el('signedOutSection');
const signedInBar = el('signedInBar');
const signedInEmail = el('signedInEmail');
const verifySection = el('verifySection');
const claimSection = el('claimSection');
const activeSection = el('activeSection');
const pendingSection = el('pendingSection');
const revokedSection = el('revokedSection');
const secretCard = el('secretCard');

const tabSignIn = el('tabSignIn');
const tabSignUp = el('tabSignUp');
const authForm = el('authForm');
const emailInput = el('emailInput');
const passwordInput = el('passwordInput');
const authSubmitBtn = el('authSubmitBtn');
const googleBtn = el('googleBtn');
const resetForm = el('resetForm');
const resetEmailInput = el('resetEmailInput');
const signOutBtn = el('signOutBtn');
const sendVerifyBtn = el('sendVerifyBtn');
const refreshVerifyBtn = el('refreshVerifyBtn');
const claimForm = el('claimForm');
const handleInput = el('handleInput');
const handleDomainSuffix = el('handleDomainSuffix');
const claimBtn = el('claimBtn');
const activeJid = el('activeJid');
const pendingJid = el('pendingJid');
const revokedJid = el('revokedJid');
const rotateBtn = el('rotateBtn');
const secretJid = el('secretJid');
const secretPassword = el('secretPassword');
const openChatHandoffBtn = el('openChatHandoffBtn');
const clearSecretBtn = el('clearSecretBtn');

let mode = 'signin';
let turnstileWidgets = { reset: null, verify: null };
let turnstileTokens = { reset: '', verify: '' };
let pendingHandoff = null;

function setBanner(message, kind = 'ok') {
  if (!message) {
    statusBanner.hidden = true;
    statusBanner.textContent = '';
    statusBanner.className = 'banner';
    return;
  }
  statusBanner.textContent = message;
  statusBanner.className = `banner is-${kind}`;
  statusBanner.hidden = false;
}

function hideAllPanels() {
  signedOutSection.hidden = true;
  signedInBar.hidden = true;
  verifySection.hidden = true;
  claimSection.hidden = true;
  activeSection.hidden = true;
  pendingSection.hidden = true;
  revokedSection.hidden = true;
}

function setMode(nextMode) {
  mode = nextMode;
  const isSignUp = mode === 'signup';
  tabSignIn.classList.toggle('is-active', !isSignUp);
  tabSignUp.classList.toggle('is-active', isSignUp);
  tabSignIn.setAttribute('aria-selected', String(!isSignUp));
  tabSignUp.setAttribute('aria-selected', String(isSignUp));
  passwordInput.autocomplete = isSignUp ? 'new-password' : 'current-password';
  authSubmitBtn.textContent = isSignUp ? 'Create account' : 'Sign in';
  setBanner('');
}

function clearSecret() {
  pendingHandoff = null;
  secretJid.value = '';
  secretPassword.value = '';
  secretCard.hidden = true;
}

function showSecret(jid, xmppPassword) {
  pendingHandoff = { jid, password: xmppPassword };
  secretJid.value = jid;
  secretPassword.value = xmppPassword;
  secretCard.hidden = false;
}

function loadTurnstileIfConfigured() {
  const siteKey = typeof cfg.turnstileSiteKey === 'string' ? cfg.turnstileSiteKey.trim() : '';
  if (!siteKey) return;

  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  script.defer = true;
  script.addEventListener('load', () => {
    if (!window.turnstile) return;
    for (const key of ['reset', 'verify']) {
      const container = el(`${key}Turnstile`);
      if (!container || turnstileWidgets[key] !== null) continue;
      turnstileWidgets[key] = window.turnstile.render(container, {
        sitekey: siteKey,
        theme: 'dark',
        callback: (token) => {
          turnstileTokens[key] = token;
        },
        'expired-callback': () => {
          turnstileTokens[key] = '';
        },
      });
    }
  });
  document.head.appendChild(script);
}

function resetTurnstile(key) {
  turnstileTokens[key] = '';
  if (window.turnstile && turnstileWidgets[key] !== null) {
    window.turnstile.reset(turnstileWidgets[key]);
  }
}

function hasFirebaseConfig(fb) {
  return Boolean(fb && typeof fb === 'object' && fb.apiKey && fb.authDomain && fb.projectId);
}

function friendlyAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/email-already-in-use') return 'An account with that email already exists.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Invalid email or password.';
  }
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters (8+ recommended).';
  if (code === 'auth/popup-closed-by-user') return 'Google sign-in popup was closed.';
  if (code === 'auth/user-disabled') return 'This account has been disabled.';
  return err instanceof Error ? err.message : 'Request failed.';
}

async function callBridge(bridgeUrl, path, { idToken, body = {} } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const res = await fetch(`${bridgeUrl}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status}).`);
  }
  return data;
}

if (!hasFirebaseConfig(cfg.firebase)) {
  configMissingSection.hidden = false;
} else {
  let bridgeUrl;
  try {
    bridgeUrl = resolveAuthBridgeUrl(cfg, window.location);
  } catch (err) {
    setBanner(err instanceof Error ? err.message : 'Invalid authBridgeUrl.', 'error');
    throw err;
  }

  const domain = (cfg.defaultDomain || window.location.hostname || '').toLowerCase();
  handleDomainSuffix.textContent = domain ? `@${domain}` : '';

  const app = initializeApp(cfg.firebase);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const googleProvider = new GoogleAuthProvider();

  loadTurnstileIfConfigured();

  async function renderUserState(user) {
    hideAllPanels();
    if (!user) {
      signedOutSection.hidden = false;
      clearSecret();
      return;
    }

    signedInEmail.textContent = user.email || user.uid;
    signedInBar.hidden = false;

    if (!user.emailVerified) {
      verifySection.hidden = false;
      return;
    }

    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (!snap.exists()) {
        claimSection.hidden = false;
        return;
      }
      const data = snap.data();
      if (data.status === 'active') {
        activeJid.textContent = data.jid;
        activeSection.hidden = false;
      } else if (data.status === 'pending') {
        pendingJid.textContent = data.jid || '';
        pendingSection.hidden = false;
      } else {
        revokedJid.textContent = data.jid || '';
        revokedSection.hidden = false;
        clearSecret();
      }
    } catch {
      setBanner('Could not load your account record from Firestore.', 'error');
    }
  }

  onAuthStateChanged(auth, (user) => {
    void renderUserState(user);
  });

  tabSignIn.addEventListener('click', () => setMode('signin'));
  tabSignUp.addEventListener('click', () => setMode('signup'));

  authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setBanner('');
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email || password.length < 6) {
      setBanner('Enter a valid email and password.', 'error');
      return;
    }
    authSubmitBtn.disabled = true;
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        passwordInput.value = '';
        if (!cfg.turnstileSiteKey) {
          try {
            const idToken = await cred.user.getIdToken(true);
            await callBridge(bridgeUrl, '/send-verification', { idToken });
            setBanner('Account created. Verification email sent via Resend.', 'ok');
          } catch (mailErr) {
            setBanner(
              `Account created, but sending the email failed: ${friendlyAuthError(mailErr)}`,
              'error'
            );
          }
        } else {
          setBanner('Account created. Complete the challenge below to send your verification email.', 'ok');
        }
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        passwordInput.value = '';
      }
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      authSubmitBtn.disabled = false;
    }
  });

  googleBtn.addEventListener('click', async () => {
    setBanner('');
    googleBtn.disabled = true;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      googleBtn.disabled = false;
    }
  });

  resetForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setBanner('');
    const email = resetEmailInput.value.trim();
    if (!email) {
      setBanner('Enter the email address for your web account.', 'error');
      return;
    }
    try {
      const data = await callBridge(bridgeUrl, '/send-reset', {
        body: { email, turnstileToken: turnstileTokens.reset },
      });
      setBanner(data.message || 'If an account exists, a reset link has been sent.', 'ok');
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      resetTurnstile('reset');
    }
  });

  signOutBtn.addEventListener('click', async () => {
    clearSecret();
    setBanner('');
    await signOut(auth);
  });

  sendVerifyBtn.addEventListener('click', async () => {
    const user = auth.currentUser;
    if (!user) return;
    setBanner('');
    sendVerifyBtn.disabled = true;
    try {
      const idToken = await user.getIdToken(true);
      const data = await callBridge(bridgeUrl, '/send-verification', {
        idToken,
        body: { turnstileToken: turnstileTokens.verify },
      });
      if (data.alreadyVerified) {
        await reload(user);
        await user.getIdToken(true);
        await renderUserState(auth.currentUser);
      } else {
        setBanner(data.message || 'Verification email sent.', 'ok');
      }
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      sendVerifyBtn.disabled = false;
      resetTurnstile('verify');
    }
  });

  refreshVerifyBtn.addEventListener('click', async () => {
    const user = auth.currentUser;
    if (!user) return;
    setBanner('');
    refreshVerifyBtn.disabled = true;
    try {
      await reload(user);
      await user.getIdToken(true);
      if (!auth.currentUser?.emailVerified) {
        setBanner('Email is not verified yet. Check your inbox and spam folder.', 'error');
      }
      await renderUserState(auth.currentUser);
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      refreshVerifyBtn.disabled = false;
    }
  });

  claimForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    setBanner('');
    const handle = handleInput.value.trim().toLowerCase();
    claimBtn.disabled = true;
    try {
      const idToken = await user.getIdToken(true);
      const data = await callBridge(bridgeUrl, '/claim-handle', {
        idToken,
        body: { handle },
      });
      showSecret(data.jid, data.xmppPassword);
      setBanner('Handle claimed! Save your one-time XMPP app-password below.', 'ok');
      await renderUserState(user);
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      claimBtn.disabled = false;
    }
  });

  rotateBtn.addEventListener('click', async () => {
    const user = auth.currentUser;
    if (!user) return;
    setBanner('');
    rotateBtn.disabled = true;
    try {
      const idToken = await user.getIdToken(true);
      const data = await callBridge(bridgeUrl, '/rotate-password', { idToken });
      showSecret(data.jid, data.xmppPassword);
      setBanner('New XMPP app-password generated. Other devices have been signed out.', 'ok');
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      rotateBtn.disabled = false;
    }
  });

  for (const btn of document.querySelectorAll('[data-copy]')) {
    btn.addEventListener('click', async () => {
      const target = el(btn.getAttribute('data-copy'));
      if (!target?.value) return;
      try {
        await navigator.clipboard.writeText(target.value);
        setBanner('Copied to clipboard.', 'ok');
      } catch {
        target.select();
        setBanner('Select and copy the highlighted field.', 'ok');
      }
    });
  }

  openChatHandoffBtn.addEventListener('click', () => {
    if (!pendingHandoff) return;
    try {
      window.sessionStorage.setItem(
        HANDOFF_STORAGE_KEY,
        JSON.stringify({
          jid: pendingHandoff.jid,
          password: pendingHandoff.password,
          createdAt: Date.now(),
        })
      );
    } catch {
      setBanner('Copy your password above and sign in on the chat page.', 'error');
      return;
    }
    window.location.assign('../');
  });

  clearSecretBtn.addEventListener('click', () => {
    clearSecret();
    setBanner('Cleared from screen.', 'ok');
  });
}
