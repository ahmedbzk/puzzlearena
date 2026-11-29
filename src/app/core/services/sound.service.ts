import { Injectable, computed, signal } from '@angular/core';

export interface AudioPrefs {
  masterVolume: number;
  sfxVolume: number;
  uiVolume: number;
  muted: boolean;
}

const DEFAULTS: AudioPrefs = { masterVolume: 80, sfxVolume: 80, uiVolume: 60, muted: false };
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
  private ctx?: AudioContext;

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
    this.click('sfx', 0.16);
    this.tone('sfx', 880, 0.08, 'sine', 0.08);
  }

  board(): void {
    this.click('sfx', 0.2);
    this.tone('sfx', 660, 0.09, 'sine', 0.1);
    this.tone('sfx', 990, 0.12, 'sine', 0.08, 0.06);
  }

  countdown(final = false): void {
    this.tone('sfx', final ? 1040 : 520, final ? 0.35 : 0.15, 'square', 0.06);
  }

  win(): void {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone('sfx', f, 0.35, 'triangle', 0.09, i * 0.09));
  }

  lose(): void {
    [440, 392, 330].forEach((f, i) => this.tone('sfx', f, 0.3, 'triangle', 0.08, i * 0.12));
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
  preview(channel: 'sfx' | 'ui'): void {
    if (channel === 'ui') this.ui();
    else this.join();
  }

  // ------------------------------------------------------------ engine

  private audio(channel: 'sfx' | 'ui'): { ctx: AudioContext; gainValue: number } | null {
    const p = this.prefs();
    const level = (p.masterVolume / 100) * ((channel === 'sfx' ? p.sfxVolume : p.uiVolume) / 100);
    if (p.muted || level <= 0) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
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
