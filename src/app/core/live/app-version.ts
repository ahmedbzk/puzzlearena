/**
 * Version of this build. Raise it with every store release: the admin panel can then
 * require a minimum version per platform (older builds are asked to update).
 */
export const APP_VERSION = '1.0.0';

export type Platform = 'web' | 'android' | 'ios' | 'steam';

/** Which build this is: Capacitor (mobile) and Electron (Steam) announce themselves. */
export function currentPlatform(): Platform {
  const w = window as unknown as { Capacitor?: { getPlatform?: () => string }; process?: { versions?: { electron?: string } } };
  const cap = w.Capacitor?.getPlatform?.();
  if (cap === 'android' || cap === 'ios') return cap;
  if (w.process?.versions?.electron || /Electron/i.test(navigator.userAgent)) return 'steam';
  return 'web';
}

/** -1 / 0 / 1 for dotted versions ("1.2.10" > "1.2.9"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
