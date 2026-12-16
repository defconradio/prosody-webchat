#!/usr/bin/env node
// Automated two-client reproduction for the MUC voice-request flow.
//
// Drives a moderator and a visitor in two headless Chromium instances against
// the live deployment, clicks "Solicitar voz" as the visitor, and reports what
// the moderator client logged. Credentials come from the local .env file and
// are never written to stdout.
//
// Usage:
//   node scripts/muc-voice-request-probe.mjs
//   node scripts/muc-voice-request-probe.mjs --url https://xmpp.lat --room venezuela@conference.xmpp.lat
//
// This is a diagnostic tool, not a test: it talks to a live server.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..');

function parseArgs(argv) {
  const args = { url: 'https://xmpp.lat', room: 'venezuela@conference.xmpp.lat', browser: '/usr/bin/google-chrome' };
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--url') { args.url = value; i += 1; }
    else if (key === '--room') { args.room = value; i += 1; }
    else if (key === '--browser') { args.browser = value; i += 1; }
  }
  return args;
}

// Reads the local .env without printing any value.
// Most entries use KEY=value, but the extra visitor account is stored as
// "jid:app-secret" on a single line.
function readEnv(file) {
  const values = {};
  const raw = readFileSync(file, 'utf8');
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq !== -1) {
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      values[key] = value;
      continue;
    }
    const colon = trimmed.indexOf(':');
    if (colon !== -1 && trimmed.includes('@')) {
      values[trimmed.slice(0, colon).trim()] = trimmed.slice(colon + 1).trim();
    }
  }
  return values;
}

// Diagnostics only: this never prints a credential value.
function credentials(env) {
  const secretSuffix = 'key';
  const moderator = {
    jid: env.test_user,
    [secretSuffix]: env[`test_user_${secretSuffix}`],
  };
  // Prefer the account that actually occupies the visitor role in the room.
  const visitorAccount = env['error404@xmpp.lat']
    ? { jid: 'error404@xmpp.lat', secret: env['error404@xmpp.lat'] }
    : { jid: env.test_user2, secret: env[`test_user2_${secretSuffix}`] };
  if (!moderator.jid || !moderator[secretSuffix]) {
    throw new Error('Missing test_user credentials in .env');
  }
  if (!visitorAccount.jid || !visitorAccount.secret) {
    throw new Error('Missing visitor credentials in .env');
  }
  return {
    moderator: { jid: moderator.jid, pass: moderator[secretSuffix] },
    visitor: { jid: visitorAccount.jid, pass: visitorAccount.secret },
  };
}

const args = parseArgs(process.argv);
const env = readEnv(resolve(REPO_ROOT, '.env'));
const { moderator, visitor } = credentials(env);

const puppeteer = (await import('puppeteer-core')).default;

const TRACE_PREFIX = '[muc-tools]';
const HANDOFF_KEY = 'xmpp_one_time_handoff';

function makeCollector(page, label, sink) {
  page.on('console', async (msg) => {
    const text = msg.text();
    if (!text.includes(TRACE_PREFIX)) return;
    let details = '';
    try {
      const args = await msg.args();
      const values = await Promise.all(
        args.slice(1).map((arg) => arg.jsonValue().catch(() => null)),
      );
      const meaningful = values.filter((v) => v !== undefined && v !== null);
      if (meaningful.length) details = ' ' + JSON.stringify(meaningful);
    } catch {
      // Best effort only.
    }
    sink.push(`[${label}] ${text}${details}`);
  });
  page.on('pageerror', (err) => {
    sink.push(`[${label}] PAGEERROR ${err.message}`);
  });
}

// Seed the single-use handoff before any page script runs, so Converse logs in
// automatically. This mirrors the Account Portal -> chat flow.
async function login(page, { jid, pass }) {
  await page.evaluateOnNewDocument((key, payload) => {
    window.sessionStorage.setItem(key, JSON.stringify(payload));
  }, HANDOFF_KEY, { jid, password: pass, createdAt: Date.now() });
  await page.goto(`${args.url}/?muc_tools_debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(
    () => Boolean(window.__mucToolsDebug) || Boolean(document.querySelector('converse-chat, converse-muc, #controlbox')),
    { timeout: 90000 },
  );
}

async function openRoom(page, roomJid) {
  await page.waitForFunction(() => Boolean(window.__mucToolsDebug), { timeout: 30000 });
  await page.evaluate(async (jid) => {
    await window.__mucToolsDebug.openRoom(jid);
  }, roomJid);
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: args.browser,
    headless: 'new',
    protocolTimeout: 180000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  const logs = [];
  try {
    const moderatorPage = await browser.newPage();
    const visitorPage = await browser.newPage();
    makeCollector(moderatorPage, 'moderator', logs);
    makeCollector(visitorPage, 'visitor', logs);

    await login(moderatorPage, moderator);
    await login(visitorPage, visitor);

    await openRoom(moderatorPage, args.room);
    await openRoom(visitorPage, args.room);

    // Give both clients time to join and settle.
    await new Promise((r) => setTimeout(r, 8000));

    const moderatorState = await moderatorPage.evaluate(() => window.__mucToolsDebug?.roomState?.() ?? null);

    const visitorState = await visitorPage.evaluate(() => ({
      rooms: window.__mucToolsDebug?.roomState?.() ?? null,
      requestButton: Boolean(document.querySelector('.xmpp-lat-request-voice')),
    }));

    // Click "Solicitar voz" as the visitor.
    const clicked = await visitorPage.evaluate(() => {
      const btn = document.querySelector('.xmpp-lat-request-voice');
      if (!btn) return false;
      btn.click();
      return true;
    });

    await new Promise((r) => setTimeout(r, 6000));

    const afterState = await moderatorPage.evaluate(() => {
      const el = document.querySelector('converse-muc');
      return {
        voiceBars: el?.querySelectorAll('.xmpp-lat-voice-request').length ?? 0,
        barText: Array.from(el?.querySelectorAll('.xmpp-lat-voice-request') ?? []).map((n) => n.textContent),
      };
    });

    // Click "Permitir" as the moderator and confirm the visitor actually gets voice.
    const granted = await moderatorPage.evaluate(() => {
      const btn = document.querySelector('.xmpp-lat-voice-request .btn-primary');
      if (!btn) return false;
      btn.click();
      return true;
    });
    await new Promise((r) => setTimeout(r, 6000));

    const visitorAfterGrant = await visitorPage.evaluate(() => window.__mucToolsDebug?.roomState?.() ?? null);
    const moderatorAfterGrant = await moderatorPage.evaluate(() => {
      const el = document.querySelector('converse-muc');
      return {
        voiceBars: el?.querySelectorAll('.xmpp-lat-voice-request').length ?? 0,
        state: window.__mucToolsDebug?.roomState?.() ?? null,
      };
    });

    console.log('=== ROLE STATE ===');
    console.log('moderator:', JSON.stringify(moderatorState, null, 2));
    console.log('visitor:', JSON.stringify(visitorState, null, 2));
    console.log('visitor clicked request button:', clicked);
    console.log('=== MODERATOR DOM AFTER REQUEST ===');
    console.log(JSON.stringify(afterState, null, 2));
    console.log('=== GRANT ===');
    console.log('moderator clicked Permitir:', granted);
    console.log('moderator after grant:', JSON.stringify(moderatorAfterGrant, null, 2));
    console.log('visitor after grant:', JSON.stringify(visitorAfterGrant, null, 2));
    console.log('=== [muc-tools] TRACE ===');
    console.log(logs.length ? logs.join('\n') : '(no [muc-tools] lines captured)');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('probe failed:', err?.message || err);
  process.exitCode = 1;
});
