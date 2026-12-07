import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { mediaUrl } from '../../core/live/live.service';
import { AdminApi, AdminAsset } from './admin-api.service';

/**
 * Picks (or uploads) a picture from the panel's image library. Emits the stored form
 * "/api/media/<file>", or '' when cleared.
 */
@Component({
  selector: 'app-asset-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row" style="gap: 8px">
      <span class="thumb">@if (value) {<img [src]="media(value)" alt="" />} @else {<span class="muted">—</span>}</span>
      <button class="small" type="button" (click)="open()">{{ value ? 'Değiştir' : 'Görsel seç' }}</button>
      @if (value) {
        <button class="small danger" type="button" (click)="pick('')">Kaldır</button>
      }
    </div>
    @if (opened()) {
      <div class="drawer-bg" (click)="opened.set(false)">
        <div class="drawer" (click)="$event.stopPropagation()">
          <div class="row">
            <h1>Görsel seç</h1>
            <span class="spacer"></span>
            <label class="btn primary">
              Yükle
              <input type="file" accept="image/webp,image/png,image/jpeg,image/gif" hidden (change)="upload($event)" />
            </label>
            <button (click)="opened.set(false)">Kapat</button>
          </div>
          <p class="note">WEBP, PNG, JPG veya GIF · en fazla 3 MB. Saydam arka planlı PNG/WEBP ikonlar için en iyisidir.</p>
          <div class="pick-grid">
            @for (a of assets(); track a.id) {
              <button type="button" class="pick" [class.on]="value === url(a)" (click)="pick(url(a))" [title]="a.label">
                <img [src]="media(url(a))" alt="" loading="lazy" />
                <small>{{ a.label }}</small>
              </button>
            } @empty {
              <p class="muted">Henüz görsel yok. "Yükle" ile ekle.</p>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .pick-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; margin-top: 12px; }
      .pick { flex-direction: column; padding: 8px !important; height: 130px; justify-content: space-between; }
      .pick img { width: 80px; height: 80px; object-fit: contain; }
      .pick small { width: 100%; overflow: hidden; text-overflow: ellipsis; color: var(--a-dim); font-weight: 600; }
      .pick.on { border-color: var(--a-acc) !important; box-shadow: 0 0 0 2px var(--a-acc); }
    `,
  ],
})
export class AssetPickerComponent {
  private api = inject(AdminApi);
  @Input() value: string | null | undefined = '';
  @Output() changed = new EventEmitter<string>();

  readonly opened = signal(false);
  readonly assets = signal<AdminAsset[]>([]);

  media(u: string): string {
    return mediaUrl(u);
  }

  url(a: AdminAsset): string {
    return `/api/media/${a.file}`;
  }

  async open(): Promise<void> {
    this.opened.set(true);
    const list = await this.api.run(this.api.get<AdminAsset[]>('assets'));
    if (list) this.assets.set(list);
  }

  pick(url: string): void {
    this.value = url;
    this.changed.emit(url);
    this.opened.set(false);
  }

  async upload(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const a = await this.api.run(this.api.upload(file, file.name.replace(/\.[^.]+$/, '')), 'Görsel yüklendi.');
    if (a) {
      this.assets.update((l) => [a, ...l]);
      this.pick(a.url);
    }
  }
}
