import { Injectable, signal } from '@angular/core';

/**
 * Small synthesized sound effects (Web Audio), no asset files needed.
 * Can be replaced with recorded samples later without changing callers.
 */
@Injectable({ providedIn: 'root' })
export class SoundService {
  readonly muted = signal(readMuted());
  private ctx?: AudioContext;

  toggleMute(): void {
    this.muted.update((m) => !m);
    try {
      localStorage.setItem('pa.muted', this.muted() ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
  }

  pickUp(): void {
    this.tone(520, 0.05, 'triangle', 0.05);
  }

  join(): void {
    this.click(0.16);
    this.tone(880, 0.08, 'sine', 0.08);
  }

  board(): void {
    this.click(0.2);
    this.tone(660, 0.09, 'sine', 0.1);
    this.tone(990, 0.12, 'sine', 0.08, 0.06);
  }

  countdown(final = false): void {
    this.tone(final ? 1040 : 520, final ? 0.35 : 0.15, 'square', 0.06);
  }

  win(): void {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.09, i * 0.09));
  }

  lose(): void {
    [440, 392, 330].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.08, i * 0.12));
  }

  private audio(): AudioContext | null {
    if (this.muted()) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    const ctx = this.audio();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Short filtered noise burst — the "tick" of cardboard pieces meeting. */
  private click(volume: number): void {
    const ctx = this.audio();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * 0.03);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2200;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  }
}

function readMuted(): boolean {
  try {
    return localStorage.getItem('pa.muted') === '1';
  } catch {
    return false;
  }
}
