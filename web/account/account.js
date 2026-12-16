import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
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
import { ACCOUNT_BINDINGS, initContrastToggle, initI18n } from '../i18n.js';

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

const langToggleBtn = el('langToggleBtn');
const contrastToggleBtn = el('contrastToggleBtn');
const announcerEl = el('a11yAnnouncer');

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
const deleteAccountBtn = el('deleteAccountBtn');
const deleteAccountDialog = el('deleteAccountDialog');
const deleteAccountForm = el('deleteAccountForm');
const cancelDeleteBtn = el('cancelDeleteBtn');
const confirmDeleteBtn = el('confirmDeleteBtn');
const deleteAccountPassword = el('deleteAccountPassword');
const deletePasswordField = el('deletePasswordField');
const deleteConfirmJid = el('deleteConfirmJid');
const deleteJidField = el('deleteJidField');
const deleteConfirmCheckbox = el('deleteConfirmCheckbox');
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

const i18n = initI18n(window, document, { bindings: ACCOUNT_BINDINGS });
const contrast = initContrastToggle(window, document, {
  button: contrastToggleBtn,
  announcer: announcerEl,
  translate: i18n.t,
});

let mode = 'signin';
let turnstileWidgets = { reset: null, verify: null };
let turnstileTokens = { reset: '', verify: '' };
let pendingHandoff = null;
let currentUserJid = '';
let lastBannerState = null;

function setBanner(message, kind = 'ok', i18nKey = null, i18nVars = null) {
  if (!message) {
    lastBannerState = null;
    statusBanner.hidden = true;
    statusBanner.textContent = '';
    statusBanner.className = 'banner';
    return;
  }
  lastBannerState = i18nKey ? { kind, key: i18nKey, vars: i18nVars } : null;
  statusBanner.textContent = message;
  statusBanner.className = `banner is-${kind}`;
  statusBanner.hidden = false;
}

function setTranslatedBanner(key, kind = 'ok', vars = undefined) {
  setBanner(i18n.t(key, vars), kind, key, vars);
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

function setMode(nextMode, clearBanner = true) {
  mode = nextMode;
  const isSignUp = mode === 'signup';
  tabSignIn.classList.toggle('is-active', !isSignUp);
  tabSignUp.classList.toggle('is-active', isSignUp);
  tabSignIn.setAttribute('aria-selected', String(!isSignUp));
  tabSignUp.setAttribute('aria-selected', String(isSignUp));
  passwordInput.autocomplete = isSignUp ? 'new-password' : 'current-password';
  authSubmitBtn.textContent = i18n.t(isSignUp ? 'account.submitSignUp' : 'account.submitSignIn');
  if (clearBanner) {
    setBanner('');
  }
}

setMode('signin', false);

if (langToggleBtn) {
  langToggleBtn.addEventListener('click', () => {
    const nextLocale = i18n.getLocale() === 'es' ? 'en' : 'es';
    i18n.setLocale(nextLocale, { persist: true });
    contrast.syncLabels();
    setMode(mode, false);
    if (lastBannerState) {
      setTranslatedBanner(lastBannerState.key, lastBannerState.kind, lastBannerState.vars);
    }
    if (announcerEl) {
      announcerEl.textContent = i18n.t('lang.switchedAnnouncement');
    }
  });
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
        language: i18n.getLocale(),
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
  if (code === 'auth/email-already-in-use') return i18n.t('account.errEmailInUse');
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return i18n.t('account.errInvalidCredential');
  }
  if (code === 'auth/weak-password') return i18n.t('account.errWeakPassword');
  if (code === 'auth/popup-closed-by-user') return i18n.t('account.errPopupClosed');
  if (code === 'auth/user-disabled') return i18n.t('account.errUserDisabled');
  return err instanceof Error ? err.message : i18n.t('account.errGeneric');
}

async function callBridge(bridgeUrl, path, { idToken, body } = {}) {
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
    throw new Error(data.error || i18n.t('account.errHttpStatus', { status: res.status }));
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
    setBanner(err instanceof Error ? err.message : i18n.t('account.errAuthBridge'), 'error');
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
    currentUserJid = '';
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
        currentUserJid = data.jid;
        activeJid.textContent = data.jid;
        activeSection.hidden = false;
      } else if (data.status === 'pending') {
        currentUserJid = data.jid || '';
        pendingJid.textContent = data.jid || '';
        pendingSection.hidden = false;
      } else {
        currentUserJid = data.jid || '';
        revokedJid.textContent = data.jid || '';
        revokedSection.hidden = false;
        clearSecret();
      }
    } catch {
      setTranslatedBanner('account.errFirestore', 'error');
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
      setTranslatedBanner('account.errInvalidCredentialsInput', 'error');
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
            setTranslatedBanner('account.msgCreatedVerifySent', 'ok');
          } catch (mailErr) {
            setTranslatedBanner('account.msgCreatedEmailFailed', 'error', {
              reason: friendlyAuthError(mailErr),
            });
          }
        } else {
          setTranslatedBanner('account.msgCreatedTurnstile', 'ok');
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
      setTranslatedBanner('account.errEnterResetEmail', 'error');
      return;
    }
    try {
      const data = await callBridge(bridgeUrl, '/send-reset', {
        body: { email, turnstileToken: turnstileTokens.reset },
      });
      if (data.message && i18n.getLocale() === 'en') {
        setBanner(data.message, 'ok');
      } else {
        setTranslatedBanner('account.msgResetSent', 'ok');
      }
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

  deleteAccountBtn.addEventListener('click', () => {
    const user = auth.currentUser;
    if (!user) return;
    deleteAccountForm.reset();
    deleteJidField.hidden = !currentUserJid;
    deleteConfirmJid.required = Boolean(currentUserJid);
    deleteConfirmJid.placeholder = currentUserJid;
    const usesPassword = user.providerData.some((provider) => provider.providerId === 'password');
    deletePasswordField.hidden = !usesPassword;
    deleteAccountPassword.required = usesPassword;
    deleteAccountDialog.showModal();
  });

  cancelDeleteBtn.addEventListener('click', () => {
    deleteAccountDialog.close();
  });

  deleteAccountDialog.addEventListener('close', () => {
    deleteAccountPassword.value = '';
    deleteAccountForm.reset();
  });

  deleteAccountDialog.addEventListener('cancel', () => {
    deleteAccountPassword.value = '';
  });

  deleteAccountForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    setBanner('');

    if (!deleteConfirmCheckbox.checked) {
      setTranslatedBanner('account.errDeleteConfirmation', 'error');
      return;
    }
    if (currentUserJid && deleteConfirmJid.value.trim() !== currentUserJid) {
      setTranslatedBanner('account.errDeleteJidMismatch', 'error');
      return;
    }

    confirmDeleteBtn.disabled = true;
    try {
      const usesPassword = user.providerData.some((provider) => provider.providerId === 'password');
      if (usesPassword) {
        const password = deleteAccountPassword.value;
        if (!password || !user.email) {
          setTranslatedBanner('account.errDeleteReauth', 'error');
          return;
        }
        const credential = EmailAuthProvider.credential(user.email, password);
        await reauthenticateWithCredential(user, credential);
      } else {
        await reauthenticateWithPopup(user, googleProvider);
      }

      const idToken = await user.getIdToken(true);
      await callBridge(bridgeUrl, '/delete-account', {
        idToken,
        body: {
          confirmation: 'ERASE',
          confirmJid: currentUserJid || '',
        },
      });
      clearSecret();
      deleteAccountDialog.close();
      await signOut(auth);
      setTranslatedBanner('account.msgAccountDeleted', 'ok');
    } catch (err) {
      setBanner(friendlyAuthError(err), 'error');
    } finally {
      confirmDeleteBtn.disabled = false;
      deleteAccountPassword.value = '';
    }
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
      } else if (data.message && i18n.getLocale() === 'en') {
        setBanner(data.message, 'ok');
      } else {
        setTranslatedBanner('account.msgVerifySent', 'ok');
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
        setTranslatedBanner('account.msgNotVerifiedYet', 'error');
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
      setTranslatedBanner('account.msgHandleClaimed', 'ok');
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
      setTranslatedBanner('account.msgPasswordRotated', 'ok');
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
        setTranslatedBanner('account.msgCopied', 'ok');
      } catch {
        target.select();
        setTranslatedBanner('account.msgCopyFallback', 'ok');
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
      setTranslatedBanner('account.errHandoffFallback', 'error');
      return;
    }
    window.location.assign('../');
  });

  clearSecretBtn.addEventListener('click', () => {
    clearSecret();
    setTranslatedBanner('account.msgCleared', 'ok');
  });
}
