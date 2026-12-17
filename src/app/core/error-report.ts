import { ErrorHandler, Injectable } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Capacitor } from '@capacitor/core';
import { API_URL } from './api/api.service';

/** At most this many reports per page load, each different error once. */
const MAX_PER_SESSION = 10;
/** Noise that says nothing about our code (browser quirks, a closed tab, an old cached build). */
const IGNORE = /ResizeObserver loop|Script error\.?$|dynamically imported module|Importing a module script failed|Loading chunk|NG0100/i;

/**
 * Sends errors a player hits to the server ("Hatalar" in the panel), so bugs on phones we never
 * see still reach us. Server answers (HttpErrorResponse) are not bugs here and are skipped.
 */
@Injectable()
export class ReportingErrorHandler implements ErrorHandler {
  private readonly sent = new Set<string>();

  handleError(error: unknown): void {
    console.error(error);
    try {
      this.report(error);
    } catch {
      /* reporting must never break the game */
    }
  }

  private report(error: unknown): void {
    const e = (error as { rejection?: unknown })?.rejection ?? error; // unhandled promise
    if (e instanceof HttpErrorResponse) return;
    const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    if (!message || IGNORE.test(message)) return;
    if (this.sent.has(message) || this.sent.size >= MAX_PER_SESSION) return;
    this.sent.add(message);
    let token: string | null = null;
    try {
      token = localStorage.getItem('pa.token');
    } catch {
      /* storage blocked */
    }
    void fetch(`${API_URL}/client-errors`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        message,
        stack: e instanceof Error ? e.stack : undefined,
        url: location.hash || '/',
        platform: Capacitor.isNativePlatform() ? 'android' : 'web',
        userAgent: navigator.userAgent,
      }),
    }).catch(() => undefined);
  }
}
