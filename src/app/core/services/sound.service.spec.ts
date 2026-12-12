import { TestBed } from '@angular/core/testing';
import { SoundService } from './sound.service';

/** Music choice only (the service is not unlocked, so no audio is started). */
describe('SoundService music', () => {
  let sound: SoundService;
  const wanted = () => (sound as unknown as { wantedTrack: string | null }).wantedTrack;

  beforeEach(() => {
    localStorage.removeItem('pa.audio');
    TestBed.configureTestingModule({});
    sound = TestBed.inject(SoundService);
    sound.update({ muted: true });
  });

  it('refuses the match loop outside match screens', () => {
    sound.allowMatchMusic(true);
    sound.music('match');
    expect(wanted()).toBe('match');
    sound.allowMatchMusic(false);
    expect(wanted()).toBe('menu');
    sound.music('match');
    expect(wanted()).toBe('menu');
  });

  it('stops the loop at match end and brings the menu music back after the jingle', () => {
    jasmine.clock().install();
    try {
      sound.music('match');
      sound.matchOver(2);
      expect(wanted()).toBeNull();
      jasmine.clock().tick(2500);
      expect(wanted()).toBe('menu');
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('a newer choice wins over the late menu switch', () => {
    jasmine.clock().install();
    try {
      sound.matchOver(1);
      sound.music(null); // "play again": the next match screen is silent until its countdown
      jasmine.clock().tick(4000);
      expect(wanted()).toBeNull();
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
