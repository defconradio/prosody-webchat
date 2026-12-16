import { buildConverseOptions, consumeOneTimeHandoff } from './bootstrap.js';
import {
  INDEX_BINDINGS,
  initContrastToggle,
  initI18n,
} from './i18n.js';

const noticeEl = document.getElementById('setupNotice');
const titleEl = document.getElementById('noticeTitle');
const messageEl = document.getElementById('noticeMessage');
const commandEl = document.getElementById('noticeCommand');
const accountLinkEl = document.getElementById('accountLink');
const langToggleBtnEl = document.getElementById('langToggleBtn');
const contrastToggleBtnEl = document.getElementById('contrastToggleBtn');
const announcerEl = document.getElementById('a11yAnnouncer');
const welcomeBannerEl = document.getElementById('welcomeBanner');
const dismissWelcomeBtnEl = document.getElementById('dismissWelcomeBtn');

const WELCOME_STORAGE_KEY = 'prosody-webchat-welcome-dismissed';

const i18n = initI18n(window, document, { bindings: INDEX_BINDINGS });
const contrast = initContrastToggle(window, document, {
  button: contrastToggleBtnEl,
  announcer: announcerEl,
  translate: i18n.t,
});

function showNotice(title, message, commandText = '') {
  if (!noticeEl) return;
  titleEl.textContent = title;
  messageEl.textContent = message;
  if (commandText) {
    commandEl.textContent = commandText;
    commandEl.hidden = false;
  } else {
    commandEl.hidden = true;
  }
  noticeEl.hidden = false;
}

if (langToggleBtnEl) {
  langToggleBtnEl.addEventListener('click', () => {
    const nextLocale = i18n.getLocale() === 'es' ? 'en' : 'es';
    i18n.setLocale(nextLocale, { persist: true });
    contrast.syncLabels();
    if (announcerEl) {
      announcerEl.textContent = i18n.t('lang.switchedAnnouncement');
    }
    // Reload so Converse.js initializes cleanly in the newly chosen locale bundle.
    window.location.reload();
  });
}

try {
  if (welcomeBannerEl && window.sessionStorage.getItem(WELCOME_STORAGE_KEY) === '1') {
    welcomeBannerEl.hidden = true;
  }
} catch {
  // Session storage can be blocked in hardened browsers; the banner remains usable.
}

if (welcomeBannerEl && dismissWelcomeBtnEl) {
  dismissWelcomeBtnEl.addEventListener('click', () => {
    welcomeBannerEl.hidden = true;
    try {
      window.sessionStorage.setItem(WELCOME_STORAGE_KEY, '1');
    } catch {
      // The dismissal still applies for the current page.
    }
  });
}

// Converse.js 14 is an ES module, so it is loaded with <script type="module">.
// Module scripts are deferred and run in document order, but main.js does not
// import the bundle, so its execution is not ordered against it by the module
// system. Wait for the global to appear instead of assuming a load order.
function converseBundleReady(timeoutMs = 15000) {
  if (window.converse && typeof window.converse.initialize === 'function') {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    const poll = () => {
      if (window.converse && typeof window.converse.initialize === 'function') {
        resolve(true);
      } else if (Date.now() >= deadline) {
        resolve(false);
      } else {
        setTimeout(poll, 50);
      }
    };
    poll();
  });
}

function observeConverseAccessibility() {
  const apply = () => {
    const label = i18n.t('converse.loginInfoLabel');
    for (const button of document.querySelectorAll('button[data-bs-title="Info"], button[data-toggle="popover"]')) {
      if (!button.getAttribute('aria-label')) {
        button.setAttribute('aria-label', label);
      }
    }

    const controlbox = document.getElementById('controlbox');
    document.body.classList.toggle(
      'converse-authenticated',
      Boolean(controlbox && !controlbox.classList.contains('logged-out'))
    );

    const brandLink = document.querySelector('converse-brand-logo .brand-heading');
    if (brandLink) {
      brandLink.setAttribute('href', './');
      brandLink.removeAttribute('target');
      brandLink.removeAttribute('rel');
      brandLink.setAttribute('aria-label', 'xmpp.lat - Seguridad y Defensa');
    }
  };

  apply();
  if (typeof MutationObserver !== 'function') return;
  const target = document.querySelector('converse-root') || document.body;
  const observer = new MutationObserver(apply);
  observer.observe(target, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
}

async function start() {
  observeConverseAccessibility();

  if (!(await converseBundleReady())) {
    showNotice(
      i18n.t('err.bundleMissingTitle'),
      i18n.t('err.bundleMissingBody'),
      './scripts/fetch-converse.sh'
    );
    return;
  }

  const handoff = consumeOneTimeHandoff(window.sessionStorage);
  let options;
  try {
    options = buildConverseOptions(window.XMPP_CONFIG, window.location, handoff, {
      locale: i18n.getLocale(),
    });
  } catch (err) {
    showNotice(
      i18n.t('err.configInvalidTitle'),
      err instanceof Error ? err.message : i18n.t('err.configInvalidFallback')
    );
    return;
  }

  try {
    await window.converse.initialize(options);
    if (noticeEl) {
      noticeEl.hidden = true;
    }
  } catch (err) {
    showNotice(
      i18n.t('err.startFailedTitle'),
      err instanceof Error ? err.message : i18n.t('err.startFailedFallback')
    );
  }
}

start();
