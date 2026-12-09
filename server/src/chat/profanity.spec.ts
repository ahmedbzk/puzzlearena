import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cleanChat } from './profanity';

const hidden = (text: string) => /\*{3}/.test(cleanChat(text));

describe('chat swear filter', () => {
  it('stars swears with suffixes, look-alike letters and repeats', () => {
    for (const w of ['siktir', 'SİKTİR', 's1kt1r', 'orospuluk', 'orospu çocuğu', 'götverenler', 'yarrağı', 'piçlik', 'amk', 'aq', 'pezevenkler', 'şerefsizsin', 'fucking', 'kancık', 'taşaklı']) {
      assert.ok(hidden(w), w + ' → ' + cleanChat(w));
    }
  });

  it('catches stems glued into a longer word and letters typed one by one', () => {
    assert.ok(hidden('ananısikeyim'), cleanChat('ananısikeyim'));
    assert.equal(cleanChat('s i k t i r git'), '****** git');
    assert.ok(hidden('o r o s p u'));
    assert.ok(hidden('a.m.k'));
  });

  it('leaves innocent words alone', () => {
    for (const w of ['sıkıldım ama devam', 'çok sıkıcı', 'sıkıntı yok', 'sık sık', 'sikke', 'götür bunu', 'ambulans', 'masa', 'iyi oyunlar', 'a b c', 'gotik']) {
      assert.equal(cleanChat(w), w, w);
    }
  });

  it('stars links', () => {
    assert.ok(!cleanChat('gel buraya www.ornek.com').includes('ornek'));
  });
});
