import { signal } from '@angular/core';

/**
 * Small screens (phones held sideways, small tablets): the game is laid out on a virtual
 * screen at least BASE_W x BASE_H and scaled down to fit, the way mobile games do. Every page
 * keeps its desktop layout instead of buttons overlapping or falling off the screen.
 *
 * The page's viewport units go through --vw / --vh / --vmin / --vmax (styles), which follow
 * the virtual screen; app-root is drawn at the virtual size and scaled with a transform.
 */
const BASE_W = 1100;
const BASE_H = 620;

/** Current scale (1 = no scaling). Screen pixels = virtual pixels × scale. */
export const viewScale = signal(1);
/** A phone held upright: the layout needs it turned sideways. */
export const portraitPhone = signal(false);

/** Virtual screen size, for code that used window.innerWidth / innerHeight. */
export function viewW(): number {
  return window.innerWidth / viewScale();
}
export function viewH(): number {
  return window.innerHeight / viewScale();
}

function fit(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const touch = matchMedia('(pointer: coarse)').matches;
  portraitPhone.set(touch && h > w && w < 820);
  const s = Math.min(1, w / BASE_W, h / BASE_H);
  const root = document.documentElement;
  viewScale.set(s);
  if (s >= 0.999) {
    root.classList.remove('scaled');
    for (const p of ['--s', '--app-w', '--app-h', '--vw', '--vh', '--vmin', '--vmax']) root.style.removeProperty(p);
    return;
  }
  const vw = w / s;
  const vh = h / s;
  root.classList.add('scaled');
  root.style.setProperty('--s', String(s));
  root.style.setProperty('--app-w', vw + 'px');
  root.style.setProperty('--app-h', vh + 'px');
  root.style.setProperty('--vw', vw / 100 + 'px');
  root.style.setProperty('--vh', vh / 100 + 'px');
  root.style.setProperty('--vmin', Math.min(vw, vh) / 100 + 'px');
  root.style.setProperty('--vmax', Math.max(vw, vh) / 100 + 'px');
}

let started = false;
/** Called once at start-up; follows resizes and turning the device. */
export function startViewport(): void {
  if (started) return;
  started = true;
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', () => setTimeout(fit, 150));
}

/** Full screen and, where the browser allows it, lock the screen sideways. */
export async function goLandscape(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    /* not allowed here (iPhone Safari): the player turns the phone */
  }
  try {
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    /* only works in full screen on Android */
  }
}
