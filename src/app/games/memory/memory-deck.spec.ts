import { DECK_SIZES, createDeck } from './memory-deck';

describe('memory deck', () => {
  it('has exactly two of every face for each size', () => {
    for (const size of DECK_SIZES) {
      const deck = createDeck(123, size.cards);
      expect(deck.length).toBe(size.cards);
      const counts = new Map<number, number>();
      deck.forEach((c) => counts.set(c.pairId, (counts.get(c.pairId) ?? 0) + 1));
      expect(counts.size).toBe(size.cards / 2);
      expect([...counts.values()].every((n) => n === 2)).toBeTrue();
      expect(size.cols * size.rows).toBe(size.cards);
    }
  });

  it('is identical for the same seed (fair multiplayer) and differs for another', () => {
    const a = createDeck(42, 36).map((c) => c.face);
    const b = createDeck(42, 36).map((c) => c.face);
    const c = createDeck(43, 36).map((c) => c.face);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
});
