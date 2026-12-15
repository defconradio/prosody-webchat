import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  ACCOUNT_BINDINGS,
  DEFAULT_LOCALE,
  INDEX_BINDINGS,
  MESSAGES,
  SUPPORTED_LOCALES,
  findMismatchedMessageKeys,
  findMissingBindingKeys,
  interpolate,
  normalizeContrast,
  normalizeLocale,
  resolveContrastPreference,
  resolveLocalePreference,
  translate,
} from '../web/i18n.js';

test('Spanish is the default locale and all dictionaries have full key parity', () => {
  assert.equal(DEFAULT_LOCALE, 'es');
  assert.deepEqual(SUPPORTED_LOCALES, ['es', 'en']);
  assert.deepEqual(findMismatchedMessageKeys(), []);
});

test('all DOM bindings exist in every supported locale', () => {
  for (const locale of SUPPORTED_LOCALES) {
    assert.deepEqual(findMissingBindingKeys(locale, INDEX_BINDINGS), []);
    assert.deepEqual(findMissingBindingKeys(locale, ACCOUNT_BINDINGS), []);
  }
});

test('every data-i18n key referenced in HTML pages exists in all locales', () => {
  const pages = [
    new URL('../web/index.html', import.meta.url),
    new URL('../web/account/index.html', import.meta.url),
  ];
  for (const pageUrl of pages) {
    const html = readFileSync(pageUrl, 'utf8');
    const matches = [...html.matchAll(/data-i18n(?:-dyn)?=["']([^"']+)["']/g)];
    for (const [, key] of matches) {
      for (const locale of SUPPORTED_LOCALES) {
        assert.ok(
          typeof MESSAGES[locale][key] === 'string' && MESSAGES[locale][key].length > 0,
          `Missing translation key "${key}" for locale "${locale}" referenced in ${pageUrl.pathname}`
        );
      }
    }
  }
});

test('locale preference resolution honors query param, storage, browser languages, then Spanish default', () => {
  assert.deepEqual(
    resolveLocalePreference({ search: '?lang=en', stored: 'es', browserLanguages: ['es-MX'] }),
    { locale: 'en', shouldPersist: true }
  );
  assert.deepEqual(
    resolveLocalePreference({ search: '', stored: 'en', browserLanguages: ['es-ES'] }),
    { locale: 'en', shouldPersist: true }
  );
  assert.deepEqual(
    resolveLocalePreference({ search: '', stored: null, browserLanguages: ['en-US', 'es-MX'] }),
    { locale: 'en', shouldPersist: false }
  );
  assert.deepEqual(
    resolveLocalePreference({ search: '?lang=fr', stored: null, browserLanguages: ['fr-FR', 'de-DE'] }),
    { locale: 'es', shouldPersist: false }
  );
  assert.equal(normalizeLocale('es-419'), 'es');
  assert.equal(normalizeLocale('pt-BR'), null);
  assert.equal(interpolate('Error ({status})', { status: 429 }), 'Error (429)');
  assert.equal(translate('nav.account', 'es'), 'Cuenta / Registrarse');
  assert.equal(translate('nav.account', 'en'), 'Account / Sign up');
});

test('contrast preference resolution supports persisted choice and prefers-contrast fallback', () => {
  assert.equal(normalizeContrast('HIGH'), 'high');
  assert.equal(normalizeContrast('unknown'), null);
  assert.deepEqual(resolveContrastPreference({ stored: 'high', prefersMore: false }), {
    contrast: 'high',
    shouldPersist: true,
  });
  assert.deepEqual(resolveContrastPreference({ stored: 'default', prefersMore: true }), {
    contrast: 'default',
    shouldPersist: true,
  });
  assert.deepEqual(resolveContrastPreference({ stored: null, prefersMore: true }), {
    contrast: 'high',
    shouldPersist: false,
  });
  assert.deepEqual(resolveContrastPreference({ stored: null, prefersMore: false }), {
    contrast: 'default',
    shouldPersist: false,
  });
});

