import { decodeReplay, encodeReplay, JigsawReplay, MAX_REPLAY_ACTIONS } from './replay';

describe('jigsaw replay encoding', () => {
  const sample: JigsawReplay = {
    v: 1,
    seed: 123456,
    pieces: 100,
    picture: 'cappadocia',
    variant: 'rotate',
    durationMs: 65432,
    actions: [
      [0, { k: 'd', i: 3, x: -120.3, y: 455.1 }],
      [250, { k: 'r', i: 7, r: 3 }],
      [900, { k: 'e' }],
      [1500, { k: 's', seed: 4294967295, n: 5 }],
      [1600, { k: 'd', i: 0, x: 0, y: 0 }],
    ],
  };

  it('round-trips exactly', () => {
    expect(decodeReplay(encodeReplay(sample))).toEqual(sample);
    const classic = { ...sample, variant: 'classic' as const, actions: [] };
    expect(decodeReplay(encodeReplay(classic))).toEqual(classic);
  });

  it('is compact', () => {
    expect(encodeReplay(sample)).toContain('[0,"d",3,-120.3,455.1]');
  });

  it('rejects malformed input', () => {
    const bad = [
      'not json',
      '{}',
      '[2,1,100,"p",0,0,[]]',
      '[1,1,100,"p",2,0,[]]',
      '[1,-1,100,"p",0,0,[]]',
      '[1,1,100,"p",0,0,[[0,"x"]]]',
      '[1,1,100,"p",0,0,[[0,"r",1,4]]]',
      '[1,1,100,"p",0,0,[[0,"d",1,"a",2]]]',
      '[1,1,100,"p",0,0,[[-5,"e"]]]',
      '[1,1,100,"p",0,0,[[0,"e",1]]]',
    ];
    for (const s of bad) expect(decodeReplay(s)).withContext(s).toBeNull();
  });

  it('caps the number of actions', () => {
    const many = '[1,1,100,"p",0,0,[' + Array(MAX_REPLAY_ACTIONS + 1).fill('[0,"e"]').join(',') + ']]';
    expect(decodeReplay(many)).toBeNull();
  });
});
