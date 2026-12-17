import { Injectable, NgZone, computed, effect, inject, signal } from '@angular/core';
import { HapticsService } from './haptics.service';

export interface AudioPrefs {
  masterVolume: number;
  sfxVolume: number;
  uiVolume: number;
  musicVolume: number;
  muted: boolean;
}

export type MusicTrack = 'menu' | 'match';

const DEFAULTS: AudioPrefs = { masterVolume: 80, sfxVolume: 80, uiVolume: 60, musicVolume: 45, muted: false };
const STORAGE_KEY = 'pa.audio';

/**
 * Synthesized sound effects (Web Audio), no asset files needed.
 * Two channels: game sounds (sfx) and interface clicks (ui), both under a master volume.
 * Preferences are cached locally and synced to the account by SettingsSyncService.
 */
@Injectable({ providedIn: 'root' })
export class SoundService {
  readonly prefs = signal<AudioPrefs>(readPrefs());
  readonly muted = computed(() => this.prefs().muted);
  /** A paused match: the music fades out and game sounds stay silent (menu clicks still play). */
  readonly paused = signal(false);
  private ctx?: AudioContext;
  /** The game is in the background (phone home screen, other tab): everything stays silent. */
  private away = typeof document !== 'undefined' && document.hidden;
  /** Phones also buzz on the same game moments (its own switch, not tied to mute). */
  private haptics = inject(HapticsService);
  private zone = inject(NgZone);

  constructor() {
    // Music follows the volume sliders (and the pause) live.
    effect(() => {
      const p = this.prefs();
      this.paused();
      this.applyMusicLevel(p);
    });
    // Home button / app switcher / screen off: stop the music; it carries on where it was on return.
    // The Android app also sends "pause" / "resume" (the WebView does not always change visibility).
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this.setAway(document.hidden));
      document.addEventListener('pause', () => this.setAway(true));
      document.addEventListener('resume', () => this.setAway(false));
    }
  }

  private setAway(away: boolean): void {
    if (away === this.away) return;
    this.away = away;
    if (!this.ctx) return;
    if (away) void this.ctx.suspend().catch(() => undefined);
    else void this.ctx.resume().catch(() => undefined);
  }

  /** Pause screens call this; always call setPaused(false) when the match resumes or ends. */
  setPaused(paused: boolean): void {
    this.paused.set(paused);
  }

  update(patch: Partial<AudioPrefs>): void {
    this.prefs.update((p) => ({ ...p, ...patch }));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs()));
    } catch {
      /* storage unavailable */
    }
  }

  toggleMute(): void {
    this.update({ muted: !this.prefs().muted });
  }

  // ------------------------------------------------------------ game sounds (sfx)

  pickUp(): void {
    this.tone('sfx', 520, 0.05, 'triangle', 0.05);
  }

  join(): void {
    this.haptics.play('tap');
    this.click('sfx', 0.16);
    this.tone('sfx', 880, 0.08, 'sine', 0.08);
  }

  board(): void {
    this.haptics.play('go');
    this.click('sfx', 0.2);
    this.tone('sfx', 660, 0.09, 'sine', 0.1);
    this.tone('sfx', 990, 0.12, 'sine', 0.08, 0.06);
  }

  /** "Get ready": a rising drum roll into a bright hit, so the match clearly begins. */
  matchIntro(): void {
    for (let i = 0; i < 10; i++) this.tone('sfx', 160 + i * 18, 0.06, 'triangle', 0.035 + i * 0.004, i * 0.05);
    this.click('sfx', 0.18);
    for (const f of [392, 523, 659]) this.tone('sfx', f, 0.45, 'triangle', 0.06, 0.52);
    this.tone('sfx', 1046, 0.3, 'sine', 0.05, 0.56);
  }

  /** A wrong move (sudoku digit): the "line" chime, but the phone buzzes twice. */
  wrong(): void {
    this.board();
    this.haptics.play('error');
  }

  countdown(final = false): void {
    if (final) this.haptics.play('go');
    this.tone('sfx', final ? 1040 : 520, final ? 0.35 : 0.15, 'square', 0.06);
  }

  /**
   * Match over: the match loop stops, a short jingle for the placement plays
   * (1st fanfare, 2nd silver, 3rd bronze, otherwise a gentle "next time"),
   * then the menu music comes back unless something else picked a track meanwhile.
   */
  matchOver(place: number | null): void {
    this.setTrack(null);
    const seconds = place === 1 ? this.win() : place === 2 ? this.silver() : place === 3 ? this.bronze() : this.lose();
    const token = this.musicToken;
    setTimeout(() => {
      if (token === this.musicToken) this.setTrack('menu');
    }, (seconds + 0.6) * 1000);
  }

  /** Victory fanfare: "ta-ta-ta-taaa", a big major chord, then a sparkle on top. Returns its length (s). */
  win(): number {
    this.haptics.play('win');
    // Brass-like pickup: three quick G's into a held C (square + triangle layered).
    const fanfare: [number, number, number][] = [
      [392, 0, 0.12],
      [392, 0.14, 0.12],
      [392, 0.28, 0.12],
      [523, 0.42, 0.55],
    ];
    for (const [f, at, len] of fanfare) {
      this.tone('sfx', f, len, 'square', 0.035, at);
      this.tone('sfx', f * 2, len, 'triangle', 0.06, at);
    }
    // Held C major chord with a low root underneath.
    for (const f of [262, 523, 659, 784, 1046]) this.tone('sfx', f, 1.4, 'triangle', f < 300 ? 0.08 : 0.055, 0.9);
    this.tone('sfx', 131, 1.2, 'sine', 0.09, 0.9);
    // Sparkles rising over the chord.
    [1568, 2093, 1760, 2637, 2349, 3136].forEach((f, i) => this.tone('sfx', f, 0.22, 'sine', 0.035, 1.0 + i * 0.11));
    this.click('sfx', 0.25);
    return 2.3;
  }

  /** 2nd place: a bright rising arpeggio into a held G major chord with a shimmer. */
  silver(): number {
    this.haptics.play('win');
    [392, 494, 587, 784].forEach((f, i) => {
      this.tone('sfx', f, 0.2, 'triangle', 0.07, i * 0.11);
      this.tone('sfx', f * 2, 0.16, 'sine', 0.025, i * 0.11);
    });
    for (const f of [196, 392, 494, 587, 784]) this.tone('sfx', f, 1.1, 'triangle', f < 250 ? 0.07 : 0.045, 0.5);
    [1175, 1568, 1976].forEach((f, i) => this.tone('sfx', f, 0.2, 'sine', 0.03, 0.6 + i * 0.12));
    return 1.6;
  }

  /** 3rd place: a short, warm "ta-daa" on an F major chord. */
  bronze(): number {
    this.haptics.play('win');
    this.tone('sfx', 349, 0.14, 'triangle', 0.075, 0);
    this.tone('sfx', 440, 0.14, 'triangle', 0.075, 0.14);
    for (const f of [175, 349, 440, 523]) this.tone('sfx', f, 0.95, 'triangle', f < 200 ? 0.07 : 0.05, 0.3);
    this.tone('sfx', 1047, 0.25, 'sine', 0.025, 0.45);
    return 1.3;
  }

  /** Not on the podium (or knocked out): three falling notes settling on a soft minor chord. */
  lose(): number {
    this.haptics.play('error');
    [440, 392, 330].forEach((f, i) => this.tone('sfx', f, 0.3, 'triangle', 0.08, i * 0.12));
    for (const f of [220, 262, 330]) this.tone('sfx', f, 0.8, 'sine', 0.04, 0.42);
    return 1.2;
  }

  // ------------------------------------------------------------ interface sounds (ui)

  /** Soft click for buttons and menus. */
  ui(): void {
    this.tone('ui', 760, 0.05, 'sine', 0.07);
  }

  /** Whoosh-like sweep for screen transitions. */
  swoosh(): void {
    const ctx = this.audio('ui');
    if (!ctx) return;
    const { ctx: c, gainValue } = ctx;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(660, t + 0.22);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.05 * gainValue, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  /** Short preview so the player hears the new volume while dragging a slider. */
  preview(channel: 'sfx' | 'ui' | 'music'): void {
    if (channel === 'ui') this.ui();
    else if (channel === 'sfx') this.join();
    // music: it is already playing at the new level
  }

  // ------------------------------------------------------------ music (generated, no audio files)

  private track: MusicTrack | null = null;
  private wantedTrack: MusicTrack | null = null;
  private musicBus?: GainNode;
  private musicTimer?: ReturnType<typeof setInterval>;
  private step = 0;
  private nextStepAt = 0;
  private unlocked = false;
  /** Bumped on every track choice, so a late "back to the menu music" after a jingle never overrides a newer one. */
  private musicToken = 0;
  /**
   * Set by the router (AppComponent) before a screen changes: outside match screens the match
   * loop is refused, so a countdown or a late timer of a match just left cannot start it again.
   */
  private matchMusicAllowed = true;

  /** Chooses the background music (null = silence). Starts once the browser allows audio. */
  music(track: MusicTrack | null): void {
    if (track === 'match' && !this.matchMusicAllowed) track = 'menu';
    this.setTrack(track);
  }

  /** Called on navigation: is the screen being opened a match screen? */
  allowMatchMusic(allowed: boolean): void {
    this.matchMusicAllowed = allowed;
    if (!allowed && this.wantedTrack === 'match') this.setTrack('menu');
  }

  private setTrack(track: MusicTrack | null): void {
    this.musicToken++;
    this.wantedTrack = track;
    if (this.unlocked) this.startTrack(track);
  }

  /** Browsers only allow audio after a click/tap: call this from the first one. */
  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.startTrack(this.wantedTrack);
  }

  private musicLevel(p: AudioPrefs): number {
    if (p.muted || this.paused()) return 0;
    const v = (p.masterVolume / 100) * (p.musicVolume / 100);
    return v * v * 0.55;
  }

  private applyMusicLevel(p: AudioPrefs): void {
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(this.musicLevel(p), this.ctx.currentTime, 0.15);
  }

  private startTrack(track: MusicTrack | null): void {
    if (track === this.track) return;
    this.track = track;
    clearInterval(this.musicTimer);
    if (!track) {
      this.fadeOutBus();
      return;
    }
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended' && !this.away) void this.ctx.resume();
    this.fadeOutBus();
    const bus = this.ctx.createGain();
    bus.gain.value = 0;
    bus.connect(this.ctx.destination);
    bus.gain.setTargetAtTime(this.musicLevel(this.prefs()), this.ctx.currentTime, 0.8);
    this.musicBus = bus;
    this.step = 0;
    this.nextStepAt = this.ctx.currentTime + 0.1;
    // Look-ahead scheduler: queue notes a little ahead of the clock. Outside Angular: it touches
    // no screen state, and inside the zone every tick (16 a second) re-checked the whole app,
    // which made phones stutter while the music played.
    this.musicTimer = this.zone.runOutsideAngular(() => setInterval(() => this.schedule(), 60));
  }

  private fadeOutBus(): void {
    const old = this.musicBus;
    if (!old || !this.ctx) return;
    old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    setTimeout(() => old.disconnect(), 1500);
    this.musicBus = undefined;
  }

  private schedule(): void {
    const ctx = this.ctx;
    const track = this.track;
    if (!ctx || !track || !this.musicBus) return;
    if (this.musicLevel(this.prefs()) <= 0) {
      this.nextStepAt = ctx.currentTime + 0.1;
      return;
    }
    const song = SONGS[track];
    const stepDur = 60 / song.bpm / 4;
    while (this.nextStepAt < ctx.currentTime + 0.25) {
      this.playStep(song, this.step, this.nextStepAt, stepDur);
      this.step++;
      this.nextStepAt += stepDur;
    }
  }

  private playStep(song: Song, step: number, t: number, stepDur: number): void {
    const bar = Math.floor(step / 16) % song.chords.length;
    const s = step % 16;
    const chord = song.chords[bar];
    if (s === 0) for (const n of chord) this.note(n, t, stepDur * 16, 'triangle', 0.05, 0.5);
    if (song.arp[s] !== null) {
      const idx = song.arp[s]!;
      const n = chord[idx % chord.length] + 12 * (1 + Math.floor(idx / chord.length));
      this.note(n, t, stepDur * 1.8, 'sine', 0.075, 0.005);
    }
    if (song.bass[s]) this.note(chord[0] - 12 * song.bass[s]!, t, stepDur * 3, 'sine', 0.16, 0.01);
    if (song.kick[s]) this.kick(t);
    if (song.hat[s]) this.hat(t, song.hat[s]!);
  }

  private note(midi: number, t: number, dur: number, type: OscillatorType, vol: number, attack: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.musicBus!);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private kick(t: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.14);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(g).connect(this.musicBus!);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  private hatBuffer?: AudioBuffer;
  private hat(t: number, vol: number): void {
    const ctx = this.ctx!;
    if (!this.hatBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.05);
      this.hatBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.hatBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.hatBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.value = 0.05 * vol;
    src.connect(hp).connect(g).connect(this.musicBus!);
    src.start(t);
  }

  // ------------------------------------------------------------ engine

  private audio(channel: 'sfx' | 'ui'): { ctx: AudioContext; gainValue: number } | null {
    const p = this.prefs();
    const level = (p.masterVolume / 100) * ((channel === 'sfx' ? p.sfxVolume : p.uiVolume) / 100);
    if (this.away || p.muted || level <= 0 || (channel === 'sfx' && this.paused())) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended' && !this.away) void this.ctx.resume();
    // Perceived loudness is closer to the square of the slider value.
    return { ctx: this.ctx, gainValue: level * level * 1.6 };
  }

  private tone(channel: 'sfx' | 'ui', freq: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    const a = this.audio(channel);
    if (!a) return;
    const t = a.ctx.currentTime + delay;
    const osc = a.ctx.createOscillator();
    const gain = a.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume * a.gainValue, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(a.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Short filtered noise burst — the "tick" of cardboard pieces meeting. */
  private click(channel: 'sfx' | 'ui', volume: number): void {
    const a = this.audio(channel);
    if (!a) return;
    const len = Math.floor(a.ctx.sampleRate * 0.03);
    const buffer = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const src = a.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = a.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2200;
    const gain = a.ctx.createGain();
    gain.gain.value = volume * a.gainValue;
    src.connect(filter).connect(gain).connect(a.ctx.destination);
    src.start();
  }
}

function readPrefs(): AudioPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
    // Older builds stored only a mute flag.
    return { ...DEFAULTS, muted: localStorage.getItem('pa.muted') === '1' };
  } catch {
    return DEFAULTS;
  }
}

// ------------------------------------------------------------ songs

interface Song {
  bpm: number;
  /** One chord (MIDI notes) per bar. */
  chords: number[][];
  /** Per 16th step: index into the chord (above the pad), or null. */
  arp: (number | null)[];
  /** Per step: bass octaves below the root (1 or 2), or null. */
  bass: (number | null)[];
  kick: (boolean | null)[];
  /** Per step: hi-hat loudness (0..1), or null. */
  hat: (number | null)[];
}

const _ = null;
const SONGS: Record<MusicTrack, Song> = {
  // Calm, warm loop for the menus: C – Am – F – G.
  menu: {
    bpm: 88,
    chords: [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
    ],
    arp: [0, _, 1, _, 2, _, 3, _, 2, _, 1, _, 2, _, 4, _],
    bass: [2, _, _, _, _, _, _, _, 2, _, _, _, _, _, 1, _],
    kick: [_, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _],
    hat: [_, _, 0.5, _, _, _, 0.5, _, _, _, 0.5, _, _, _, 0.5, _],
  },
  // Driving loop for matches: Am – F – C – G.
  match: {
    bpm: 116,
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [60, 64, 67],
      [55, 59, 62],
    ],
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3],
    bass: [2, _, _, 2, _, _, 2, _, 2, _, _, 2, _, _, 1, _],
    kick: [true, _, _, _, true, _, _, _, true, _, _, _, true, _, _, _],
    hat: [_, _, 0.8, _, _, _, 0.8, 0.4, _, _, 0.8, _, _, _, 0.8, 0.4],
  },
};
