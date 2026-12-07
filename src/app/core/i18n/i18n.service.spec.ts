import { DICTIONARIES, translate } from './i18n.service';
import { BUNDLES } from './strings';
import { DE } from './locales/de';
import { ES } from './locales/es';
import { IT } from './locales/it';
import { RU } from './locales/ru';

const EXTRA = { de: DE, es: ES, it: IT, ru: RU };

describe('i18n dictionaries', () => {
  it('Turkish and English have exactly the same keys', () => {
    const tr = Object.keys(DICTIONARIES.tr).sort();
    const en = Object.keys(DICTIONARIES.en).sort();
    expect(tr.filter((k) => !(k in DICTIONARIES.en))).withContext('missing in en').toEqual([]);
    expect(en.filter((k) => !(k in DICTIONARIES.tr))).withContext('missing in tr').toEqual([]);
    expect(tr).toEqual(en);
  });

  it('every bundle has the same keys in both languages and no key is defined twice', () => {
    const seen = new Set<string>();
    for (const b of BUNDLES) {
      expect(Object.keys(b.tr).sort()).toEqual(Object.keys(b.en).sort());
      for (const k of Object.keys(b.tr)) {
        expect(seen.has(k)).withContext(`duplicate key ${k}`).toBeFalse();
        seen.add(k);
      }
    }
  });

  it('keeps {placeholders} identical across languages', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(DICTIONARIES.tr)) {
      expect(vars(DICTIONARIES.en[k])).withContext(k).toEqual(vars(DICTIONARIES.tr[k]));
    }
  });

  for (const [lang, dict] of Object.entries(EXTRA)) {
    it(`${lang}: translates every key, adds none and keeps {placeholders}`, () => {
      const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
      const keys = Object.keys(DICTIONARIES.en);
      expect(keys.filter((k) => !(k in dict))).withContext(`missing in ${lang}`).toEqual([]);
      expect(Object.keys(dict).filter((k) => !(k in DICTIONARIES.en))).withContext(`unknown in ${lang}`).toEqual([]);
      for (const k of Object.keys(dict)) expect(vars(dict[k])).withContext(`${lang} ${k}`).toEqual(vars(DICTIONARIES.en[k]));
    });
  }

  it('replaces {name} params', () => {
    expect(translate('missing.key.{x}', { x: 1 })).toBe('missing.key.1');
  });
});
