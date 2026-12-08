import { BadRequestException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

/** What a provider tells us about the person who signed in. */
export interface SocialProfile {
  provider: 'google' | 'facebook';
  id: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
}

/** Client ids the browser needs to show the buttons (null = that provider is off). */
export function socialConfig() {
  return {
    google: process.env.GOOGLE_CLIENT_ID || null,
    facebook: process.env.FACEBOOK_APP_ID || null,
  };
}

/**
 * Google: the browser gets an ID token from Google Identity Services; Google's tokeninfo
 * endpoint checks its signature and expiry, we check it was made for our client id.
 */
export async function verifyGoogle(idToken: string): Promise<SocialProfile> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new ServiceUnavailableException('Google ile giriş şu an kapalı.');
  if (!idToken || idToken.length > 4096) throw new BadRequestException('Google girişi başarısız.');
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`).catch(() => null);
  if (!res?.ok) throw new UnauthorizedException('Google girişi başarısız.');
  const d = (await res.json()) as { aud?: string; sub?: string; email?: string; email_verified?: string | boolean; name?: string; exp?: string };
  if (d.aud !== clientId || !d.sub || Number(d.exp ?? 0) * 1000 < Date.now()) throw new UnauthorizedException('Google girişi başarısız.');
  return {
    provider: 'google',
    id: d.sub,
    email: d.email?.toLowerCase() ?? null,
    emailVerified: d.email_verified === true || d.email_verified === 'true',
    name: d.name ?? d.email?.split('@')[0] ?? 'oyuncu',
  };
}

/**
 * Facebook: the browser gets a user access token from the JS SDK; debug_token (with our app
 * token) proves it belongs to our app, then /me gives the id, name and e-mail.
 */
export async function verifyFacebook(accessToken: string): Promise<SocialProfile> {
  const appId = process.env.FACEBOOK_APP_ID;
  const secret = process.env.FACEBOOK_APP_SECRET;
  if (!appId || !secret) throw new ServiceUnavailableException('Facebook ile giriş şu an kapalı.');
  if (!accessToken || accessToken.length > 4096) throw new BadRequestException('Facebook girişi başarısız.');
  const app = `${appId}|${secret}`;
  const dbg = await fetch(`https://graph.facebook.com/debug_token?input_token=${encodeURIComponent(accessToken)}&access_token=${encodeURIComponent(app)}`).catch(() => null);
  const info = dbg?.ok ? ((await dbg.json()) as { data?: { app_id?: string; is_valid?: boolean; user_id?: string } }).data : undefined;
  if (!info?.is_valid || info.app_id !== appId || !info.user_id) throw new UnauthorizedException('Facebook girişi başarısız.');
  const me = await fetch(`https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(accessToken)}`).catch(() => null);
  const p = me?.ok ? ((await me.json()) as { id?: string; name?: string; email?: string }) : {};
  if (p.id !== info.user_id) throw new UnauthorizedException('Facebook girişi başarısız.');
  return {
    provider: 'facebook',
    id: p.id,
    email: p.email?.toLowerCase() ?? null,
    // Facebook only returns confirmed addresses.
    emailVerified: !!p.email,
    name: p.name ?? 'oyuncu',
  };
}

/** A free username from a display name: letters/digits only, 3-20 chars, number added if taken. */
export function usernameBase(name: string): string {
  const map: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' };
  const clean = name
    .replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => map[c] ?? c)
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 14);
  return clean.length >= 3 ? clean : `oyuncu${clean}`;
}
