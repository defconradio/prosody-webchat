import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function checkBalancedHtml(html, label) {
  const cleaned = html
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const stack = [];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?\/?>/g;
  for (const match of cleaned.matchAll(tagRe)) {
    const raw = match[0];
    const tag = match[1].toLowerCase();
    if (raw.startsWith('</')) {
      const top = stack.pop();
      assert.equal(top, tag, `${label}: mismatched closing tag </${tag}> (expected </${top}>)`);
    } else if (!raw.endsWith('/>') && !VOID_TAGS.has(tag)) {
      stack.push(tag);
    }
  }
  assert.deepEqual(stack, [], `${label}: unclosed HTML tags: ${stack.join(', ')}`);
}

test('HTML entrypoints have valid Spanish default language, single h1, skip link, live announcer, and clean viewport', () => {
  const pages = [
    { name: 'web/index.html', url: new URL('../web/index.html', import.meta.url) },
    { name: 'web/account/index.html', url: new URL('../web/account/index.html', import.meta.url) },
  ];

  for (const page of pages) {
    const html = readFileSync(page.url, 'utf8');
    checkBalancedHtml(html, page.name);
    assert.match(html, /<html\s+lang="es">/i, `${page.name}: expected <html lang="es">`);
    assert.match(html, /<title>[^<]+<\/title>/i, `${page.name}: missing non-empty <title>`);
    assert.match(html, /<meta\s+name="description"\s+content="[^"]+"/i, `${page.name}: missing meta description`);

    const viewport = html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/i);
    assert.ok(viewport, `${page.name}: missing viewport meta`);
    assert.doesNotMatch(viewport[1], /user-scalable\s*=\s*no|maximum-scale/i, `${page.name}: zoom must not be disabled`);

    const h1Count = (html.match(/<h1\b/gi) || []).length;
    assert.equal(h1Count, 1, `${page.name}: expected exactly 1 <h1>, found ${h1Count}`);

    assert.match(html, /class="skip-link"\s+href="#mainContent"/i, `${page.name}: missing skip link to #mainContent`);
    assert.match(html, /<main\b[^>]*id="mainContent"/i, `${page.name}: missing <main id="mainContent">`);
    assert.match(html, /aria-live="polite"/i, `${page.name}: missing aria-live="polite" status region`);
    assert.match(html, /id="contrastToggleBtn"/i, `${page.name}: missing high-contrast toggle button`);
    assert.match(html, /id="langToggleBtn"/i, `${page.name}: missing language toggle button`);
  }

  const accountHtml = readFileSync(new URL('../web/account/index.html', import.meta.url), 'utf8');
  assert.match(accountHtml, /<dialog\b[^>]*id="deleteAccountDialog"[^>]*aria-labelledby="deleteAccountTitle"/i);
  assert.match(accountHtml, /id="deleteConfirmCheckbox"[^>]*type="checkbox"/i);
  assert.match(accountHtml, /id="confirmDeleteBtn"[^>]*class="btn btn-danger"/i);
});

test('the Converse navbar is hidden and stylesheets enforce focus, reduced motion, and high contrast', () => {
  const indexHtml = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.match(indexHtml, /<!--\s*a new cat in town\s*-->/);
  assert.match(indexHtml, /id="welcomeBanner"/, 'chat index must include the welcome banner');
  assert.match(
    indexHtml,
    /href="bitcoin:bc1qj7lumv0n54suwy5a6q4lxv0lejfhzzyr8ukhn9"/,
    'welcome banner must link the published Bitcoin donation address'
  );
  assert.match(
    indexHtml,
    /src="\.\/xmpp-lat-btc-qr\.svg"/,
    'welcome banner must use the self-hosted QR asset'
  );
  assert.match(
    indexHtml,
    /<header\b[\s\S]*?<footer\b/i,
    'web/index.html must place the cat banner in the footer after the main content'
  );
  const header = indexHtml.match(/<header\b[\s\S]*?<\/header>/i)?.[0] ?? '';
  assert.doesNotMatch(header, /cat-banner|cat-pfp|cat-tagline/i, 'the cat banner must not remain in the site header');

  const cssFiles = [
    { name: 'web/style.css', url: new URL('../web/style.css', import.meta.url) },
    { name: 'web/account/account.css', url: new URL('../web/account/account.css', import.meta.url) },
  ];
  for (const file of cssFiles) {
    const css = readFileSync(file.url, 'utf8');
    assert.match(css, /:focus-visible/, `${file.name}: missing :focus-visible outline rule`);
    assert.match(css, /prefers-reduced-motion:\s*reduce/, `${file.name}: missing prefers-reduced-motion block`);
    assert.match(css, /\[data-contrast="high"\]/, `${file.name}: missing high-contrast theme`);
    assert.match(css, /prefers-contrast:\s*more/, `${file.name}: missing prefers-contrast media query`);
  }

  const indexCss = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
  assert.match(
    indexCss,
    /\.conversejs #controlbox converse-controlbox-navbar\s*\{[^}]*display:\s*none\s*!important;/s,
    'web/style.css must hide the redundant Converse navbar behind the site header'
  );
});

test('authenticated mobile chat keeps the list reachable and fills the viewport', () => {
  const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
  assert.match(
    css,
    /body\.converse-authenticated \.app-main\s*\{\s*padding-top:\s*calc\(4\.25rem \+ env\(safe-area-inset-top\)\);/,
    'authenticated chat must reserve space below the mobile header'
  );
  assert.match(
    css,
    /body\.converse-authenticated \.app-main > converse-root\s*\{\s*min-height:\s*calc\(100svh[\s\S]*?height:\s*calc\(100svh/,
    'authenticated chat root must fill the remaining mobile viewport'
  );
  assert.match(
    css,
    /body\.converse-authenticated \.welcome-banner\s*\{\s*display:\s*none;/,
    'the welcome overlay must not block authenticated mobile chat controls'
  );
  assert.match(
    css,
    /\.conversejs converse-chats\.converse-embedded > \.chatbox:not\(#controlbox\)\s*\{[^}]*top:\s*0 !important;[^}]*bottom:\s*0 !important;[^}]*height:\s*100% !important;/s,
    'active mobile chatbox must have a nonzero height'
  );
  assert.match(
    css,
    /\.conversejs converse-chats\.converse-embedded \.chatbox \.chat-head converse-controlbox-navback\s*\{[^}]*display:\s*flex !important;/s,
    'mobile chat must expose Converse’s back-to-list control'
  );
});

test('desktop login logo top spacing stays compact', () => {
  const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
  assert.match(
    css,
    /@media \(min-width:\s*721px\)\s*\{\s*body:not\(\.converse-authenticated\) \.conversejs #controlbox\.logged-out converse-brand-logo\s*\{\s*margin-top:\s*0 !important;/s,
    'desktop login logo must not inherit Converse’s large breakpoint margin'
  );
  assert.match(
    css,
    /body:not\(\.converse-authenticated\) \.conversejs #controlbox\.logged-out converse-brand-logo \.brand-heading\s*\{\s*padding-top:\s*0 !important;/,
    'desktop login logo must not inherit excess heading top padding'
  );
});

test('web client JavaScript never writes raw innerHTML', () => {
  const jsFiles = [
    new URL('../web/i18n.js', import.meta.url),
    new URL('../web/bootstrap.js', import.meta.url),
    new URL('../web/main.js', import.meta.url),
    new URL('../web/plugins/muc-tools.js', import.meta.url),
    new URL('../web/account/account.js', import.meta.url),
  ];
  for (const fileUrl of jsFiles) {
    const src = readFileSync(fileUrl, 'utf8');
    assert.doesNotMatch(src, /\.innerHTML\s*=/, `${fileUrl.pathname}: unsafe innerHTML assignment found`);
  }
});
