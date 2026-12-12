import { buildConverseOptions } from './bootstrap.js';

const noticeEl = document.getElementById('setupNotice');
const titleEl = document.getElementById('noticeTitle');
const messageEl = document.getElementById('noticeMessage');
const commandEl = document.getElementById('noticeCommand');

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

async function start() {
  if (!window.converse || typeof window.converse.initialize !== 'function') {
    showNotice(
      'Converse.js bundle not installed',
      'Run the pinned release fetcher on your host (or CI step for GitHub Pages) to download and verify Converse.js into web/vendor/converse/, then reload this page.',
      './scripts/fetch-converse.sh'
    );
    return;
  }

  let options;
  try {
    options = buildConverseOptions(window.XMPP_CONFIG, window.location);
  } catch (err) {
    showNotice(
      'Invalid client configuration',
      err instanceof Error ? err.message : 'Check web/config.js and reload.'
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
      'Failed to start Converse.js',
      err instanceof Error ? err.message : 'Unexpected initialization error.'
    );
  }
}

start();
