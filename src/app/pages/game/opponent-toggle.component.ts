import { Component } from '@angular/core';

/**
 * "Who do you play against?" — bots today, real players once the realtime
 * matchmaking server exists. Online is shown (so players know it's coming) but disabled.
 */
@Component({
  selector: 'app-opponent-toggle',
  standalone: true,
  template: `
    <div class="opp">
      <span class="label">Rakipler</span>
      <div class="seg">
        <button class="active">🤖 Botlara Karşı</button>
        <button class="online" disabled title="Gerçek oyuncularla eşleşme yakında geliyor">
          🌐 Online <span class="soon">Yakında</span>
        </button>
      </div>
      <small>Online modda gerçek oyuncularla eşleşeceksin; şimdilik rakiplerin seviyene göre ayarlanan botlar.</small>
    </div>
  `,
  styles: [
    `
      .opp { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      .label { font-size: 12px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; color: var(--text-dim); }
      .seg {
        display: flex;
        gap: 4px;
        padding: 4px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.06);
        button {
          display: flex;
          align-items: center;
          gap: 6px;
          border: none;
          background: none;
          padding: 8px 14px;
          border-radius: 9px;
          font-weight: 800;
          color: var(--text-dim);
          &.active { color: #0b0f1f; background: #a78bfa; }
          &:disabled { cursor: not-allowed; opacity: 0.75; }
        }
      }
      .soon {
        padding: 1px 7px;
        border-radius: 99px;
        font-size: 10px;
        font-weight: 900;
        color: #0b0f1f;
        background: #fbbf24;
      }
      small { flex: 1; min-width: 220px; font-size: 12px; color: var(--text-dim); }
    `,
  ],
})
export class OpponentToggleComponent {}
