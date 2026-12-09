/** Shared look for the lobby pop-ups (game-style panel over a dimmed backdrop). */
export const MODAL_STYLES = `
  /* The host is dropped into the page's grid (e.g. the lobby): it must not take a cell or a gap,
     or the whole page shifts while the pop-up is open. */
  :host { display: contents; }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 16px;
    /* No backdrop-filter: blurring the animated lobby behind it had to be redone every frame,
       which made the pop-up stutter as it opened. A darker veil reads the same. */
    background: rgba(3, 5, 15, 0.8);
    animation: fade 0.2s ease-out;
  }
  .panel-box {
    position: relative;
    width: min(var(--w, 560px), 100%);
    max-height: calc(calc(var(--vh) * 100) - 32px);
    overflow-y: auto;
    padding: 22px;
    border-radius: 24px;
    background: linear-gradient(180deg, #1d2257, #121637);
    border: 2px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
    /* No will-change here: a layer kept after the pop animation stays rasterised at the
       small start scale, so text and buttons looked blurred until hovered. */
    animation: pop 0.3s cubic-bezier(0.2, 1.4, 0.4, 1);
  }
  .title {
    margin: 0 0 4px;
    font-size: 26px;
    font-weight: 900;
    text-align: center;
    text-shadow: 0 3px 0 rgba(0, 0, 0, 0.35);
  }
  .subtitle { margin: 0 0 18px; text-align: center; color: var(--text-dim); font-size: 14px; }
  .close {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 2;
    width: 44px;
    height: 44px;
    padding: 0;
    display: grid;
    place-items: center;
    border: none;
    background: none;
    font-size: 36px; /* the drawn round button: app-icon is 1.25em = 45px */
    line-height: 0;
    cursor: pointer;
    transition: transform 0.12s ease;
    app-icon { vertical-align: 0; }
    &:hover { transform: scale(1.08) rotate(6deg); }
    &:active { transform: scale(0.94); }
  }
  .chunky {
    border: none;
    border-radius: 14px;
    border-bottom: 5px solid rgba(0, 0, 0, 0.35);
    font-weight: 900;
    transition: transform 0.12s, filter 0.15s, border-bottom-width 0.12s;
  }
  .chunky:hover:not(:disabled) { filter: brightness(1.1); transform: translateY(-2px); }
  .chunky:active:not(:disabled) { transform: translateY(3px); border-bottom-width: 2px; }
  .chunky:disabled { opacity: 0.45; cursor: not-allowed; }
  .gold { color: #3b1d00; background: linear-gradient(180deg, #ffe066, #fbbf24 55%, #f59e0b); }
  .green { background: linear-gradient(180deg, #4ade80, #16a34a); }
  .error { margin: 10px 0 0; text-align: center; color: #fda4af; font-size: 13px; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes pop { from { opacity: 0; transform: scale(0.85); } }
`;
