/**
 * Site-wide accessibility gate — axe-core against every user-facing page.
 *
 * Run locally before committing, or from CI (.github/workflows/accessibility.yml).
 * Serves ./web over loopback HTTP if A11Y_URL is not set, then scans /,
 * /?lang=en, /account/, and /account/?lang=en (both default and high-contrast modes)
 * with axe-core in headless Chromium.
 *
 * Dependencies:  npm i --no-save puppeteer-core axe-core
 * Browser:       /usr/bin/google-chrome-stable (override via A11Y_BROWSER)
 * Tags scanned:  wcag2a, wcag2aa, wcag21a, wcag21aa, best-practice
 */

import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { execSync } from 'node:child_process';
import { extname, join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const WEB_ROOT = resolve(process.cwd(), 'web');
const BROWSER = process.env.A11Y_BROWSER || '/usr/bin/google-chrome-stable';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

function startStaticServer(rootDir, port = 0) {
  return new Promise((resolveServer, rejectServer) => {
    const server = createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
        if (!relPath || relPath.endsWith('/')) {
          relPath += 'index.html';
        }
        const filePath = resolve(rootDir, relPath);
        if (!filePath.startsWith(rootDir)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
        if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
          res.writeHead(404).end('Not found');
          return;
        }
        const mime = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime });
        res.end(readFileSync(filePath));
      } catch {
        res.writeHead(500).end('Internal error');
      }
    });
    server.once('error', rejectServer);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolveServer({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

function findBrowser() {
  const candidates = [BROWSER, process.env.A11Y_BROWSER].filter(Boolean);
  const glob = (base) => {
    try {
      return readdirSync(base, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .flatMap((d) => [
          join(base, d.name, 'chrome-linux', 'chrome'),
          join(base, d.name, 'chrome-linux64', 'chrome'),
        ]);
    } catch {
      return [];
    }
  };
  candidates.push(...glob(join(process.env.HOME || '', '.cache', 'ms-playwright')));
  candidates.push(...glob(join(process.env.HOME || '', '.cache', 'puppeteer')));
  for (const cmd of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']) {
    try {
      candidates.push(execSync(`command -v ${cmd}`, { shell: '/bin/bash' }).toString().trim());
    } catch {}
  }
  return candidates.find((candidate) => {
    try {
      return statSync(candidate).isFile();
    } catch {
      return false;
    }
  });
}

const axePath = join(process.cwd(), 'node_modules', 'axe-core', 'axe.min.js');
if (!existsSync(axePath)) {
  console.error('axe-core is not installed. Run: npm install --no-save puppeteer-core axe-core');
  process.exit(1);
}

const browserPath = findBrowser();
if (!browserPath) {
  console.error('No Chromium/Chrome binary found for a11y-check.mjs.');
  process.exit(1);
}

let serverHandle = null;
let baseUrl = process.env.A11Y_URL;
if (!baseUrl) {
  const port = Number(process.env.A11Y_PORT || 0);
  serverHandle = await startStaticServer(WEB_ROOT, port);
  baseUrl = serverHandle.baseUrl;
}
baseUrl = baseUrl.replace(/\/+$/, '');

const TARGETS = [
  { label: '/ (es)', url: `${baseUrl}/`, testHighContrast: true },
  { label: '/?lang=en', url: `${baseUrl}/?lang=en`, testHighContrast: false },
  { label: '/account/ (es)', url: `${baseUrl}/account/`, testHighContrast: true },
  { label: '/account/?lang=en', url: `${baseUrl}/account/?lang=en`, testHighContrast: false },
];

const launch = puppeteer.default?.launch ?? puppeteer.launch;
const browser = await launch({
  executablePath: browserPath,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

let failed = 0;
const summary = [];

async function runAxeScan(page) {
  return page.evaluate(
    async (tags) =>
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: tags },
      }),
    TAGS
  );
}

try {
  for (const target of TARGETS) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.setViewport({ width: 1280, height: 800 });
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('h1', { timeout: 5000 });
      await page.addScriptTag({ path: axePath });

      const defaultResults = await runAxeScan(page);
      const violations = [...defaultResults.violations];

      if (target.testHighContrast) {
        const toggle = await page.$('#contrastToggleBtn');
        if (toggle) {
          await toggle.click();
          const highContrastResults = await runAxeScan(page);
          for (const v of highContrastResults.violations) {
            violations.push({ ...v, help: `[high-contrast] ${v.help}` });
          }
        }
      }

      if (!violations.length && !errors.length) {
        summary.push({ route: target.label, ok: true, details: [] });
        console.log(`  PASS  ${target.label}`);
      } else {
        failed++;
        const details = [
          ...violations.map((v) => `[${v.impact}] ${v.id}: ${v.help}`),
          ...errors.map((e) => `pageerror: ${e}`),
        ];
        summary.push({ route: target.label, ok: false, details });
        console.log(`  FAIL  ${target.label}`);
        for (const d of details) console.log(`      ${d}`);
      }
      await page.close();
    } catch (err) {
      failed++;
      summary.push({ route: target.label, ok: false, details: [err.message] });
      console.log(`  ERROR ${target.label} — ${err.message}`);
      try {
        await page.close();
      } catch {}
    }
  }
} finally {
  await browser.close();
  if (serverHandle) {
    serverHandle.server.close();
  }
}

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    '### axe-core accessibility gate',
    '',
    `Tags: \`${TAGS.join(', ')}\``,
    '',
    '| Page | Result |',
    '|---|---|',
    ...summary.map((r) => `| \`${r.route}\` | ${r.ok ? '✅ PASS' : '❌ FAIL'} |`),
    '',
  ];
  const bad = summary.filter((r) => !r.ok);
  if (bad.length) {
    lines.push('Details:', '', '```');
    for (const r of bad) for (const d of r.details) lines.push(`${r.route}: ${d}`);
    lines.push('```');
  }
  lines.push(failed ? '**Result: FAILED** — merge blocked.' : '**Result: 0 violations.**', '');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
}

process.exit(failed ? 1 : 0);
