import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LANGUAGES, availableLanguages } from '../../core/i18n/i18n.service';
import { LocalText } from './admin-api.service';

/**
 * One text in every language the game offers (built-in and panel languages), one tab per
 * language. A missing language shows English to those players, then Turkish.
 */
@Component({
  selector: 'app-local-text',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="lt">
      <div class="lt-tabs">
        @for (l of langs(); track l.id) {
          <button type="button" class="small" [class.on]="lang() === l.id" [class.empty]="!value[l.id]" (click)="lang.set(l.id)">{{ l.id.toUpperCase() }}</button>
        }
      </div>
      @if (multiline) {
        <textarea [ngModel]="value[lang()] ?? ''" (ngModelChange)="set($event)" [placeholder]="placeholder()"></textarea>
      } @else {
        <input [ngModel]="value[lang()] ?? ''" (ngModelChange)="set($event)" [placeholder]="placeholder()" style="width: 100%" />
      }
    </div>
  `,
  styles: [
    `
      .lt { display: grid; gap: 6px; }
      .lt-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
      .lt-tabs .on { background: rgba(124, 92, 255, 0.25) !important; border-color: var(--a-acc) !important; color: #fff !important; }
      .lt-tabs .empty { opacity: 0.55; }
    `,
  ],
})
export class LocalTextComponent {
  @Input() value: Partial<LocalText> = {};
  @Input() multiline = false;
  @Output() valueChange = new EventEmitter<LocalText>();

  readonly lang = signal('tr');
  readonly langs = computed(() => {
    const all = [...LANGUAGES, ...availableLanguages()];
    return all.filter((l, i) => all.findIndex((x) => x.id === l.id) === i);
  });

  placeholder(): string {
    const l = this.lang();
    return l === 'tr' ? 'Türkçe metin' : `${l.toUpperCase()} metni (boş = İngilizce / Türkçe gösterilir)`;
  }

  set(text: string): void {
    const next = { ...this.value, [this.lang()]: text };
    if (!text.trim()) delete next[this.lang()];
    this.value = next;
    this.valueChange.emit(next as LocalText);
  }
}
