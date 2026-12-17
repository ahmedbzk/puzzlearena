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

/** A text box has focus on a touch screen: the on-screen keyboard is (probably) open. */
export const keyboardOpen = signal(false);
let lastW = 0;
/** Window height with the keyboard closed (taken at the last real fit). */
let fullH = 0;
let liftTimer: ReturnType<typeof setTimeout> | undefined;

/** Inside the Android app (Capacitor): its WebView may not shrink when the keyboard opens. */
function nativeApp(): boolean {
  return !!(window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
}

/**
 * The keyboard covers the lower part of the screen. If the box being typed in sits under it,
 * slide the whole game up just enough that the box (and what is above it, like the chat
 * messages) shows right above the keys. 0 = no lift.
 */
function lift(): void {
  const root = root0();
  const el = document.activeElement as HTMLElement | null;
  if (!keyboardOpen() || !el || !typingTarget()) {
    root.style.removeProperty('--kb-lift');
    return;
  }
  const vv = window.visualViewport;
  let avail = vv ? vv.height + vv.offsetTop : window.innerHeight;
  // The app's WebView did not shrink: assume the usual landscape keyboard (a bit over half).
  if (nativeApp() && fullH && avail > fullH * 0.85) avail = fullH * 0.42;
  const current = parseFloat(root.style.getPropertyValue('--kb-lift')) || 0;
  const r = el.getBoundingClientRect();
  const bottom = r.bottom + current; // where it sits without the lift
  const top = r.top + current;
  const need = Math.max(0, Math.min(bottom + 14 - avail, top - 8));
  if (need > 1) root.style.setProperty('--kb-lift', Math.round(need) + 'px');
  else root.style.removeProperty('--kb-lift');
}
function liftSoon(): void {
  clearTimeout(liftTimer);
  // Twice: right away, and after the keyboard finished sliding in (the window shrinks late).
  lift();
  liftTimer = setTimeout(lift, 350);
}

function typingTarget(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'color'].includes((el as HTMLInputElement).type);
}

function fit(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const touch = matchMedia('(pointer: coarse)').matches;
  // The keyboard opening only takes height away: keep the scale, or the whole game would
  // shrink to a sliver above the keys. The keyboard just covers the bottom for a while.
  if (touch && typingTarget() && w === lastW && root0().classList.contains('scaled')) {
    liftSoon();
    return;
  }
  lastW = w;
  fullH = h;
  root0().classList.toggle('touch', touch);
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

const root0 = () => document.documentElement;

let started = false;
/** Called once at start-up; follows resizes and turning the device. */
export function startViewport(): void {
  if (started) return;
  started = true;
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', () => setTimeout(fit, 150));
  const touch = () => matchMedia('(pointer: coarse)').matches;
  document.addEventListener('focusin', () => {
    keyboardOpen.set(touch() && typingTarget());
    liftSoon();
  });
  window.visualViewport?.addEventListener('resize', () => keyboardOpen() && liftSoon());
  // Keyboard closed: back to the full-size fit.
  document.addEventListener('focusout', () =>
    setTimeout(() => {
      const open = touch() && typingTarget();
      keyboardOpen.set(open);
      if (!open) {
        root0().style.removeProperty('--kb-lift');
        fit();
      } else liftSoon();
    }, 120),
  );
}

type WebkitDocument = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

/**
 * Whether this browser can put the page in full screen. iPhone Safari (and every iPhone
 * browser, they all use Safari's engine) can't: only videos go full screen there.
 */
export function fullscreenSupported(): boolean {
  const d = document as WebkitDocument;
  return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

/** Opened from the home screen (installed app): already without browser bars. */
export function runningStandalone(): boolean {
  return (
    matchMedia('(display-mode: fullscreen)').matches ||
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isFullscreen(): boolean {
  const d = document as WebkitDocument;
  return !!(d.fullscreenElement || d.webkitFullscreenElement);
}

/** Enters full screen (older iPad Safari only knows the webkit name). */
export async function enterFullscreen(): Promise<void> {
  const el = document.documentElement as WebkitElement;
  if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
  else await el.webkitRequestFullscreen?.();
}

export async function exitFullscreen(): Promise<void> {
  const d = document as WebkitDocument;
  if (d.exitFullscreen) await d.exitFullscreen();
  else await d.webkitExitFullscreen?.();
}

/** Full screen and, where the browser allows it, lock the screen sideways. */
export async function goLandscape(): Promise<void> {
  try {
    if (fullscreenSupported() && !isFullscreen()) await enterFullscreen();
  } catch {
    /* not allowed here (iPhone Safari): the player turns the phone */
  }
  try {
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    /* only works in full screen on Android */
  }
}
