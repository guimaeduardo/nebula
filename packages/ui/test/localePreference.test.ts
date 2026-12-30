import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOCALE_STORAGE_KEY,
  detectBrowserLocale,
  detectInitialLocale,
  persistLocale,
  readStoredLocale,
  type LocaleStorageLike
} from '../src/lib/i18n/localePreference.ts';

function memoryStorage(initial: Record<string, string> = {}): LocaleStorageLike & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    }
  };
}

test('detectInitialLocale prioriza localStorage válido sobre o idioma do navegador', () => {
  assert.equal(
    detectInitialLocale({
      storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'pt-BR' }),
      navigator: { languages: ['en-US'], language: 'en-US' }
    }),
    'pt-BR'
  );
  assert.equal(
    detectInitialLocale({
      storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'en' }),
      navigator: { languages: ['pt-BR'], language: 'pt-BR' }
    }),
    'en'
  );
  assert.equal(
    detectInitialLocale({
      storage: memoryStorage({ [LOCALE_STORAGE_KEY]: 'fr' }),
      navigator: { languages: ['pt-BR'], language: 'pt-BR' }
    }),
    'pt-BR'
  );
});

test('detectInitialLocale usa navigator.languages e navigator.language quando não há cache', () => {
  assert.equal(detectInitialLocale({ storage: null, navigator: { languages: ['pt-BR', 'en-US'] } }), 'pt-BR');
  assert.equal(detectInitialLocale({ storage: null, navigator: { languages: ['en-US', 'pt-BR'] } }), 'en');
  assert.equal(detectInitialLocale({ storage: null, navigator: { languages: [], language: 'pt-PT' } }), 'pt-BR');
  assert.equal(detectInitialLocale({ storage: null, navigator: { language: 'fr-FR' } }), 'en');
});

test('detectInitialLocale cai para en sem cache nem navegador', () => {
  assert.equal(detectBrowserLocale(null), null);
  assert.equal(detectBrowserLocale({}), null);
  assert.equal(detectInitialLocale({ storage: null, navigator: null }), 'en');
  assert.equal(detectInitialLocale(), 'en');
});

test('persistLocale grava o idioma escolhido para os próximos carregamentos', () => {
  const storage = memoryStorage();
  persistLocale('pt-BR', storage);
  assert.equal(storage.values.get(LOCALE_STORAGE_KEY), 'pt-BR');
  assert.equal(readStoredLocale(storage), 'pt-BR');
  assert.equal(detectInitialLocale({ storage, navigator: { language: 'en-US' } }), 'pt-BR');

  persistLocale('en', storage);
  assert.equal(storage.values.get(LOCALE_STORAGE_KEY), 'en');
  assert.equal(readStoredLocale(storage), 'en');

  const throwingStorage: LocaleStorageLike = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    }
  };
  assert.equal(readStoredLocale(throwingStorage), null);
  assert.doesNotThrow(() => persistLocale('pt-BR', throwingStorage));
});
