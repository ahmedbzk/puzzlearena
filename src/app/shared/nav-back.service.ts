import { DestroyRef, Injectable, Signal, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

interface BackEntry {
  title: Signal<string | null>;
  go: () => void;
}

/**
 * The back button at the top left of the top bar (where the logo used to be). A page says
 * what "back" means for it, and optionally a title shown next to the button, by calling
 * `useNavBack()` in its constructor; it is undone when the page goes away. Pages that say
 * nothing get "back to the previous screen" (or the lobby when there is none).
 */
@Injectable({ providedIn: 'root' })
export class NavBackService {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly entry = signal<BackEntry | null>(null);
  readonly title = computed(() => this.entry()?.title() ?? null);

  set(e: BackEntry): () => void {
    this.entry.set(e);
    return () => {
      if (this.entry() === e) this.entry.set(null);
    };
  }

  go(): void {
    const e = this.entry();
    if (e) return e.go();
    // Opened straight on this page (link, reload): nothing to go back to but the lobby.
    if (window.history.length > 1) this.location.back();
    else void this.router.navigate(['/']);
  }
}

/** Call in a page's constructor: the top bar's back button runs `go`, with `title` beside it. */
export function useNavBack(go: () => void, title: Signal<string | null> = signal(null)): void {
  const undo = inject(NavBackService).set({ title, go });
  inject(DestroyRef).onDestroy(undo);
}
