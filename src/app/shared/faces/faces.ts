/**
 * PuzzleArena's own animated avatars: hand-written SVG drawn in code (no image files,
 * no third-party art, no licence). An avatar value "svg:<id>" means one of these;
 * anything else is shown as an emoji, so old avatars keep working.
 *
 * Moving parts carry shared animation classes (see FACE_CSS):
 *   f-bob · f-float · f-squish · f-tilt (whole body)   f-blink (eyes)
 *   f-ear-l / f-ear-r (ear wiggle)   f-wave (tentacles, flags)   f-glow (lights)
 *   f-flame (fire)   f-twinkle (sparkles)   f-flap (flippers)
 */

import { localized } from '../../core/i18n/i18n.service';

export const FACE_PREFIX = 'svg:';

const INK = '#1e1b2e';

/** An eye with a shine; blinks as a group. */
function eye(cx: number, cy: number, r: number, delay = 0): string {
  return `<g class="f-blink" style="animation-delay:${delay}s"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK}"/><circle cx="${cx + r * 0.35}" cy="${cy - r * 0.38}" r="${r * 0.36}" fill="#fff"/></g>`;
}
function eyes(y: number, gap: number, r: number, delay = 0): string {
  return eye(50 - gap, y, r, delay) + eye(50 + gap, y, r, delay);
}
function cheeks(y: number, gap: number, color = '#ff8fa3'): string {
  return `<ellipse cx="${50 - gap}" cy="${y}" rx="6" ry="3.6" fill="${color}" opacity=".55"/><ellipse cx="${50 + gap}" cy="${y}" rx="6" ry="3.6" fill="${color}" opacity=".55"/>`;
}
function smile(y: number, w = 7, color = INK): string {
  return `<path d="M${50 - w} ${y} Q50 ${y + w * 0.9} ${50 + w} ${y}" stroke="${color}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
}
/** Cat-like "w" mouth. */
function catMouth(y: number): string {
  return `<path d="M43.5 ${y} q3.2 3.6 6.5 0 q3.3 3.6 6.5 0" stroke="${INK}" stroke-width="2.3" fill="none" stroke-linecap="round"/>`;
}

export interface FaceDef {
  id: string;
  name: string;
  /** Main colour (seat glow, chips). */
  color: string;
  svg: string;
}

const FACES: FaceDef[] = [
  {
    id: 'cat',
    name: 'Pamuk Kedi',
    color: '#f6a04d',
    svg: `<g class="f-bob">
      <g class="f-ear-l"><path d="M20 46 L25 12 L47 32 Z" fill="#f6a04d"/><path d="M26 38 L28.5 21 L40 32 Z" fill="#ffb4c2"/></g>
      <g class="f-ear-r"><path d="M80 46 L75 12 L53 32 Z" fill="#f6a04d"/><path d="M74 38 L71.5 21 L60 32 Z" fill="#ffb4c2"/></g>
      <ellipse cx="50" cy="58" rx="35" ry="31" fill="#f6a04d"/>
      <path d="M43 29 v7 M50 28 v9 M57 29 v7" stroke="#d9822b" stroke-width="3.6" fill="none" stroke-linecap="round"/>
      <ellipse cx="50" cy="72" rx="19" ry="13" fill="#fde3c4"/>
      ${eyes(55, 13, 5.2)}
      <path d="M46.5 64 h7 l-3.5 3.6 z" fill="#ff7a93"/>
      ${catMouth(68)}
      <path d="M22 62 h11 M23 68 l10 -3 M78 62 h-11 M77 68 l-10 -3" stroke="#7c4a1e" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>
      ${cheeks(65, 22)}
    </g>`,
  },
  {
    id: 'fox',
    name: 'Kıvılcım Tilki',
    color: '#f97316',
    svg: `<g class="f-bob">
      <g class="f-ear-l"><path d="M18 44 L22 8 L46 30 Z" fill="#f97316"/><path d="M22 18 L22 8 L30 16 Z" fill="#3b2314"/><path d="M25 36 L26.5 19 L39 30 Z" fill="#fde7d4"/></g>
      <g class="f-ear-r"><path d="M82 44 L78 8 L54 30 Z" fill="#f97316"/><path d="M78 18 L78 8 L70 16 Z" fill="#3b2314"/><path d="M75 36 L73.5 19 L61 30 Z" fill="#fde7d4"/></g>
      <path d="M14 50 Q16 26 50 24 Q84 26 86 50 Q86 84 50 90 Q14 84 14 50 Z" fill="#f97316"/>
      <path d="M16 58 Q50 98 84 58 Q66 70 50 64 Q34 70 16 58 Z" fill="#fff7ed"/>
      ${eyes(52, 15, 5.2, 0.3)}
      <ellipse cx="50" cy="67" rx="5" ry="3.6" fill="${INK}"/>
      ${smile(73, 5)}
    </g>`,
  },
  {
    id: 'panda',
    name: 'Bambu Panda',
    color: '#94a3b8',
    svg: `<g class="f-bob">
      <g class="f-ear-l"><circle cx="24" cy="30" r="13" fill="#27272a"/></g>
      <g class="f-ear-r"><circle cx="76" cy="30" r="13" fill="#27272a"/></g>
      <ellipse cx="50" cy="57" rx="36" ry="32" fill="#f8fafc"/>
      <ellipse cx="35" cy="54" rx="10" ry="12.5" fill="#27272a" transform="rotate(-28 35 54)"/>
      <ellipse cx="65" cy="54" rx="10" ry="12.5" fill="#27272a" transform="rotate(28 65 54)"/>
      <g class="f-blink"><circle cx="36" cy="53" r="4.2" fill="#fff"/><circle cx="37" cy="52" r="2" fill="${INK}"/></g>
      <g class="f-blink"><circle cx="64" cy="53" r="4.2" fill="#fff"/><circle cx="63" cy="52" r="2" fill="${INK}"/></g>
      <ellipse cx="50" cy="67" rx="5.5" ry="3.8" fill="#27272a"/>
      ${smile(72, 5)}
      ${cheeks(68, 23)}
      <g class="f-tilt" style="transform-origin:80% 20%"><path d="M76 74 l12 -20" stroke="#4ade80" stroke-width="4" stroke-linecap="round"/><path d="M84 60 q6 -2 8 -8 q-7 1 -8 8" fill="#22c55e"/></g>
    </g>`,
  },
  {
    id: 'frog',
    name: 'Zıpzıp Kurbağa',
    color: '#4ade80',
    svg: `<g class="f-squish">
      <circle cx="31" cy="36" r="15" fill="#4ade80"/><circle cx="69" cy="36" r="15" fill="#4ade80"/>
      <ellipse cx="50" cy="64" rx="38" ry="27" fill="#4ade80"/>
      <ellipse cx="50" cy="74" rx="24" ry="12" fill="#bbf7d0"/>
      <circle cx="31" cy="35" r="10.5" fill="#fff"/><circle cx="69" cy="35" r="10.5" fill="#fff"/>
      ${eye(32, 36, 5.6)}${eye(68, 36, 5.6)}
      <path d="M30 62 Q50 78 70 62" stroke="#14532d" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M46 70 q4 6 8 0 z" fill="#fb7185"/>
      ${cheeks(62, 27)}
    </g>`,
  },
  {
    id: 'bunny',
    name: 'Pofuduk Tavşan',
    color: '#f9a8d4',
    svg: `<g class="f-bob">
      <g class="f-ear-l"><ellipse cx="37" cy="22" rx="9" ry="23" fill="#fff1f5"/><ellipse cx="37" cy="23" rx="4.5" ry="16" fill="#f9a8d4"/></g>
      <g class="f-ear-r" style="animation-delay:.4s"><ellipse cx="63" cy="22" rx="9" ry="23" fill="#fff1f5"/><ellipse cx="63" cy="23" rx="4.5" ry="16" fill="#f9a8d4"/></g>
      <ellipse cx="50" cy="62" rx="32" ry="29" fill="#fff1f5"/>
      ${eyes(57, 12, 5)}
      <path d="M47 65 h6 l-3 3 z" fill="#f472b6"/>
      ${catMouth(69)}
      <rect x="46.5" y="71" width="7" height="6" rx="1.5" fill="#fff" stroke="#e5e7eb"/>
      ${cheeks(67, 20)}
    </g>`,
  },
  {
    id: 'bear',
    name: 'Bal Ayı',
    color: '#b7793f',
    svg: `<g class="f-bob">
      <g class="f-ear-l"><circle cx="24" cy="32" r="13" fill="#b7793f"/><circle cx="24" cy="32" r="7" fill="#e2b07a"/></g>
      <g class="f-ear-r"><circle cx="76" cy="32" r="13" fill="#b7793f"/><circle cx="76" cy="32" r="7" fill="#e2b07a"/></g>
      <ellipse cx="50" cy="58" rx="35" ry="32" fill="#b7793f"/>
      <ellipse cx="50" cy="70" rx="17" ry="13" fill="#e9c398"/>
      ${eyes(53, 14, 5)}
      <ellipse cx="50" cy="65" rx="6" ry="4.2" fill="#3b2314"/>
      ${smile(72, 5, '#3b2314')}
      ${cheeks(64, 24)}
      <g class="f-tilt"><path d="M70 18 q4 -6 9 -2 q4 4 -1 8 z" fill="#facc15"/><path d="M73 16 q2 -3 4 0" stroke="#a16207" stroke-width="1.2" fill="none"/></g>
    </g>`,
  },
  {
    id: 'penguin',
    name: 'Buzul Penguen',
    color: '#38bdf8',
    svg: `<g class="f-bob">
      <g class="f-flap" style="transform-origin:22% 55%"><ellipse cx="16" cy="66" rx="7" ry="15" fill="#1f2937" transform="rotate(22 16 66)"/></g>
      <g class="f-flap" style="transform-origin:78% 55%;animation-direction:reverse"><ellipse cx="84" cy="66" rx="7" ry="15" fill="#1f2937" transform="rotate(-22 84 66)"/></g>
      <ellipse cx="50" cy="56" rx="33" ry="36" fill="#1f2937"/>
      <path d="M50 38 Q30 30 27 52 Q26 82 50 86 Q74 82 73 52 Q70 30 50 38 Z" fill="#f8fafc"/>
      ${eyes(52, 11, 4.8)}
      <path d="M43 61 L57 61 L50 69 Z" fill="#fb923c"/>
      ${cheeks(62, 18)}
      <path d="M28 24 q22 -16 44 0" stroke="#ef4444" stroke-width="6" fill="none" stroke-linecap="round"/>
      <circle cx="50" cy="13" r="5" fill="#fff"/>
    </g>`,
  },
  {
    id: 'owl',
    name: 'Bilge Baykuş',
    color: '#a16207',
    svg: `<g class="f-tilt">
      <path d="M20 38 L22 14 L38 30 Z M80 38 L78 14 L62 30 Z" fill="#8b5e34"/>
      <ellipse cx="50" cy="58" rx="34" ry="33" fill="#8b5e34"/>
      <path d="M34 76 q4 4 8 0 M46 80 q4 4 8 0 M58 76 q4 4 8 0" stroke="#d6a76b" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <circle cx="35" cy="49" r="13" fill="#fef3c7"/><circle cx="65" cy="49" r="13" fill="#fef3c7"/>
      ${eye(35, 49, 7)}${eye(65, 49, 7)}
      <path d="M45 58 L55 58 L50 67 Z" fill="#f59e0b"/>
    </g>`,
  },
  {
    id: 'slime',
    name: 'Jöle',
    color: '#38bdf8',
    svg: `<g class="f-squish">
      <path d="M12 82 Q10 44 50 22 Q90 44 88 82 Q50 92 12 82 Z" fill="#38bdf8"/>
      <path d="M26 46 Q34 32 46 30" stroke="#e0f2fe" stroke-width="5" fill="none" stroke-linecap="round" opacity=".85"/>
      <circle cx="68" cy="34" r="3" fill="#e0f2fe" opacity=".8"/>
      ${eyes(58, 12, 5.5)}
      <path d="M42 70 Q50 78 58 70" stroke="${INK}" stroke-width="2.6" fill="#0c4a6e" stroke-linecap="round"/>
      ${cheeks(68, 21, '#f0abfc')}
    </g>`,
  },
  {
    id: 'robot',
    name: 'Bip Robot',
    color: '#94a3b8',
    svg: `<g class="f-bob">
      <path d="M50 26 V14" stroke="#64748b" stroke-width="3.5" stroke-linecap="round"/>
      <circle class="f-glow" cx="50" cy="11" r="5.5" fill="#f43f5e"/>
      <rect x="10" y="48" width="9" height="18" rx="3" fill="#64748b"/><rect x="81" y="48" width="9" height="18" rx="3" fill="#64748b"/>
      <rect x="16" y="26" width="68" height="62" rx="16" fill="#cbd5e1"/>
      <rect x="23" y="35" width="54" height="38" rx="10" fill="#0f172a"/>
      <g class="f-blink"><rect x="32" y="44" width="11" height="12" rx="3" fill="#22d3ee"/></g>
      <g class="f-blink"><rect x="57" y="44" width="11" height="12" rx="3" fill="#22d3ee"/></g>
      <path d="M38 63 h4 v3 h4 v-3 h4 v3 h4 v-3 h4" stroke="#22d3ee" stroke-width="2.2" fill="none" stroke-linejoin="round"/>
      <circle cx="26" cy="81" r="2.5" fill="#64748b"/><circle cx="74" cy="81" r="2.5" fill="#64748b"/>
    </g>`,
  },
  {
    id: 'ghost',
    name: 'Boo Hayalet',
    color: '#e2e8f0',
    svg: `<g class="f-float">
      <path d="M18 86 V48 A32 32 0 0 1 82 48 V86 l-8 -7 l-8 7 l-8 -7 l-8 7 l-8 -7 l-8 7 l-8 -7 Z" fill="#f1f5f9"/>
      <path d="M26 40 Q32 26 46 24" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>
      <g class="f-blink"><ellipse cx="39" cy="50" rx="5" ry="7" fill="${INK}"/></g>
      <g class="f-blink"><ellipse cx="61" cy="50" rx="5" ry="7" fill="${INK}"/></g>
      <ellipse cx="50" cy="65" rx="5" ry="6.5" fill="${INK}"/>
      ${cheeks(60, 20, '#c4b5fd')}
    </g>`,
  },
  {
    id: 'octopus',
    name: 'Mürekkep Ahtapot',
    color: '#a855f7',
    svg: `<g class="f-bob">
      <g class="f-wave" style="transform-origin:50% 0%"><path d="M22 60 Q12 80 20 92" stroke="#a855f7" stroke-width="8" fill="none" stroke-linecap="round"/></g>
      <g class="f-wave" style="transform-origin:50% 0%;animation-delay:-.4s"><path d="M37 66 Q32 84 38 95" stroke="#9333ea" stroke-width="8" fill="none" stroke-linecap="round"/></g>
      <g class="f-wave" style="transform-origin:50% 0%;animation-delay:-.8s"><path d="M63 66 Q68 84 62 95" stroke="#9333ea" stroke-width="8" fill="none" stroke-linecap="round"/></g>
      <g class="f-wave" style="transform-origin:50% 0%;animation-delay:-1.2s"><path d="M78 60 Q88 80 80 92" stroke="#a855f7" stroke-width="8" fill="none" stroke-linecap="round"/></g>
      <ellipse cx="50" cy="44" rx="33" ry="31" fill="#a855f7"/>
      <circle cx="34" cy="26" r="4" fill="#d8b4fe"/><circle cx="64" cy="22" r="3" fill="#d8b4fe"/><circle cx="72" cy="34" r="2.4" fill="#d8b4fe"/>
      ${eyes(46, 12, 5.5)}
      ${smile(58, 6)}
      ${cheeks(56, 21)}
    </g>`,
  },
  {
    id: 'alien',
    name: 'Zorp Uzaylı',
    color: '#84cc16',
    svg: `<g class="f-float">
      <path d="M34 26 L24 8 M66 26 L76 8" stroke="#65a30d" stroke-width="3.5" stroke-linecap="round"/>
      <circle class="f-glow" cx="24" cy="8" r="5" fill="#facc15"/><circle class="f-glow" cx="76" cy="8" r="5" fill="#facc15" style="animation-delay:-.7s"/>
      <path d="M50 20 Q86 22 84 56 Q80 90 50 92 Q20 90 16 56 Q14 22 50 20 Z" fill="#84cc16"/>
      <circle cx="50" cy="52" r="17" fill="#fff"/>
      <g class="f-blink"><circle cx="50" cy="53" r="10" fill="#4c1d95"/><circle cx="50" cy="53" r="5" fill="${INK}"/><circle cx="54" cy="49" r="3" fill="#fff"/></g>
      ${smile(77, 6, '#365314')}
      ${cheeks(72, 22, '#fda4af')}
    </g>`,
  },
  {
    id: 'dragon',
    name: 'Alev Ejderha',
    color: '#22c55e',
    svg: `<g class="f-bob">
      <path d="M27 32 L15 6 L40 25 Z M73 32 L85 6 L60 25 Z" fill="#fde047" stroke="#ca8a04" stroke-width="2" stroke-linejoin="round"/>
      <path d="M38 24 L43 12 L48 23 L53 11 L58 23 L62 13 L64 25 Z" fill="#ef4444"/>
      <ellipse cx="50" cy="55" rx="35" ry="31" fill="#22c55e"/>
      <path d="M22 44 q4 -4 8 0 M70 44 q4 -4 8 0" stroke="#15803d" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <ellipse cx="50" cy="71" rx="23" ry="14" fill="#86efac"/>
      <ellipse cx="42" cy="66" rx="2.6" ry="2" fill="#14532d"/><ellipse cx="58" cy="66" rx="2.6" ry="2" fill="#14532d"/>
      <g class="f-blink"><ellipse cx="36" cy="49" rx="6.5" ry="7.5" fill="#fef9c3"/><ellipse cx="37" cy="49" rx="2.6" ry="6" fill="${INK}"/></g>
      <g class="f-blink"><ellipse cx="64" cy="49" rx="6.5" ry="7.5" fill="#fef9c3"/><ellipse cx="63" cy="49" rx="2.6" ry="6" fill="${INK}"/></g>
      <path d="M37 76 Q50 84 63 76" stroke="#14532d" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <path d="M41 77.5 l2.5 5 l2.5 -4.2 Z M59 77.5 l-2.5 5 l-2.5 -4.2 Z" fill="#fff"/>
      <circle class="f-smoke" cx="45" cy="62" r="3.2" fill="#cbd5e1"/>
      <circle class="f-smoke" cx="55" cy="62" r="3.2" fill="#cbd5e1" style="animation-delay:-1.1s"/>
      <g class="f-breath">
        <path d="M58 79 Q70 66 92 70 Q85 76 96 83 Q84 84 90 92 Q72 90 58 82 Z" fill="#f97316"/>
        <path d="M60 80 Q70 73 84 75 Q79 79 86 84 Q72 85 60 81.5 Z" fill="#fde047"/>
        <circle cx="92" cy="66" r="2.2" fill="#fdba74"/><circle cx="97" cy="76" r="1.6" fill="#fde047"/>
      </g>
    </g>`,
  },
  {
    id: 'ninja',
    name: 'Gölge Ninja',
    color: '#64748b',
    svg: `<g class="f-bob">
      <g class="f-wave" style="transform-origin:0% 50%"><path d="M80 40 Q92 34 98 40 Q90 44 80 46 Z" fill="#dc2626"/><path d="M80 44 Q90 48 96 56 Q86 54 80 48 Z" fill="#b91c1c"/></g>
      <circle cx="50" cy="54" r="35" fill="#1f2937"/>
      <rect x="15" y="37" width="70" height="8" fill="#dc2626"/>
      <rect x="21" y="47" width="58" height="18" rx="9" fill="#fcd9b6"/>
      <g class="f-blink"><path d="M29 55 q6 -5 12 0 q-6 3 -12 0 Z" fill="${INK}"/></g>
      <g class="f-blink"><path d="M59 55 q6 -5 12 0 q-6 3 -12 0 Z" fill="${INK}"/></g>
      <path d="M34 50 l8 2 M66 50 l-8 2" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M30 78 q20 -6 40 0" stroke="#374151" stroke-width="2" fill="none"/>
    </g>`,
  },
  {
    id: 'star',
    name: 'Parıltı Yıldız',
    color: '#facc15',
    svg: `<g class="f-twinkle" style="animation-delay:-.3s"><path d="M12 22 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#fde68a"/></g>
    <g class="f-twinkle" style="animation-delay:-1.1s"><path d="M86 70 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#fde68a"/></g>
    <g class="f-tilt">
      <path d="M50 8 L61.8 34.5 L90.5 37.5 L69 56.8 L75 85 L50 70.5 L25 85 L31 56.8 L9.5 37.5 L38.2 34.5 Z" fill="#facc15" stroke="#f59e0b" stroke-width="3" stroke-linejoin="round"/>
      <path d="M38 34 Q44 24 50 20" stroke="#fef9c3" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      ${eyes(49, 9, 4.4)}
      ${smile(58, 5)}
      ${cheeks(56, 16, '#fb923c')}
    </g>`,
  },

  // ------------------------------------------------------------ animated emotes (value "svg:e-…")
  {
    id: 'e-heart',
    name: 'Atan Kalp',
    color: '#f43f5e',
    svg: `<g class="f-twinkle" style="animation-delay:-.4s"><path d="M14 18 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#fda4af"/></g>
    <g class="f-twinkle" style="animation-delay:-1s"><path d="M86 74 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#fda4af"/></g>
    <g class="f-beat"><path d="M50 86 C20 66 10 48 16 34 C22 20 42 18 50 34 C58 18 78 20 84 34 C90 48 80 66 50 86 Z" fill="#f43f5e" stroke="#be123c" stroke-width="3"/>
    <path d="M26 36 Q30 28 38 28" stroke="#fecdd3" stroke-width="4" fill="none" stroke-linecap="round"/></g>`,
  },
  {
    id: 'e-laugh',
    name: 'Kahkaha',
    color: '#facc15',
    svg: `<g class="f-shake"><circle cx="50" cy="52" r="40" fill="#facc15" stroke="#eab308" stroke-width="3"/><path d="M26 34 Q34 20 50 17" stroke="#fef9c3" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
      <path d="M30 44 q7 -8 14 0 M56 44 q7 -8 14 0" stroke="${INK}" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <path d="M28 56 Q50 92 72 56 Z" fill="#7f1d1d"/><path d="M36 76 Q50 86 64 76 Q50 70 36 76 Z" fill="#fb7185"/>
      <path d="M30 56 H70" stroke="#fff" stroke-width="4" stroke-linecap="round"/></g>
    <path class="f-tear-l" d="M18 44 q-6 8 0 12 q6 -4 0 -12 Z" fill="#7dd3fc"/>
    <path class="f-tear-r" d="M82 44 q-6 8 0 12 q6 -4 0 -12 Z" fill="#7dd3fc"/>`,
  },
  {
    id: 'e-wow',
    name: 'Şok',
    color: '#facc15',
    svg: `<g class="f-bob"><circle cx="50" cy="52" r="40" fill="#facc15" stroke="#eab308" stroke-width="3"/><path d="M26 34 Q34 20 50 17" stroke="#fef9c3" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
      <circle cx="36" cy="44" r="9" fill="#fff"/><circle cx="64" cy="44" r="9" fill="#fff"/>
      <g class="f-blink"><circle cx="36" cy="45" r="4.5" fill="${INK}"/></g><g class="f-blink"><circle cx="64" cy="45" r="4.5" fill="${INK}"/></g>
      <path d="M26 30 q8 -6 16 -2 M58 28 q8 -4 16 2" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>
      <ellipse class="f-gasp" cx="50" cy="70" rx="8" ry="10" fill="#7f1d1d"/></g>
    <path class="f-sweat" d="M80 26 q-6 9 0 13 q6 -4 0 -13 Z" fill="#7dd3fc"/>`,
  },
  {
    id: 'e-cool',
    name: 'Çok Havalı',
    color: '#facc15',
    svg: `<g class="f-tilt"><circle cx="50" cy="52" r="40" fill="#facc15" stroke="#eab308" stroke-width="3"/><path d="M26 34 Q34 20 50 17" stroke="#fef9c3" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
      <path d="M38 70 Q52 78 64 66" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/>
      <g class="f-shades"><path d="M18 40 H82 V45 H78 Q76 58 63 58 Q53 58 52 45 H48 Q47 58 37 58 Q24 58 22 45 H18 Z" fill="#111827"/>
      <path d="M28 44 l6 -1 M58 44 l6 -1" stroke="#60a5fa" stroke-width="2.5" stroke-linecap="round"/></g></g>`,
  },
  {
    id: 'e-angry',
    name: 'Öfke',
    color: '#ef4444',
    svg: `<circle class="f-smoke" cx="26" cy="18" r="5" fill="#e2e8f0"/><circle class="f-smoke" cx="74" cy="18" r="5" fill="#e2e8f0" style="animation-delay:-1s"/>
    <g class="f-shake"><circle cx="50" cy="54" r="40" fill="#ef4444" stroke="#b91c1c" stroke-width="3"/>
      <path d="M26 36 L44 44 M74 36 L56 44" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
      <g class="f-blink"><circle cx="37" cy="51" r="5" fill="${INK}"/></g><g class="f-blink"><circle cx="63" cy="51" r="5" fill="${INK}"/></g>
      <path d="M36 74 Q50 62 64 74" stroke="${INK}" stroke-width="3.6" fill="none" stroke-linecap="round"/></g>`,
  },
  {
    id: 'e-cry',
    name: 'Hüngür Hüngür',
    color: '#60a5fa',
    svg: `<g class="f-bob"><circle cx="50" cy="52" r="40" fill="#facc15" stroke="#eab308" stroke-width="3"/><path d="M26 34 Q34 20 50 17" stroke="#fef9c3" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
      <path d="M28 40 q8 -6 16 2 M56 42 q8 -8 16 -2" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M30 50 q6 4 12 0 M58 50 q6 4 12 0" stroke="${INK}" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <path d="M36 76 Q50 62 64 76 Q50 70 36 76 Z" fill="#7f1d1d"/>
      <rect x="31" y="52" width="9" height="34" rx="4.5" fill="#7dd3fc" opacity=".8"/><rect x="60" y="52" width="9" height="34" rx="4.5" fill="#7dd3fc" opacity=".8"/></g>
    <circle class="f-drop" cx="35" cy="86" r="4" fill="#7dd3fc"/><circle class="f-drop" cx="65" cy="86" r="4" fill="#7dd3fc" style="animation-delay:-.5s"/>`,
  },
  {
    id: 'e-sleep',
    name: 'Uykum Geldi',
    color: '#a78bfa',
    svg: `<g class="f-tilt" style="animation-duration:4s"><circle cx="50" cy="52" r="40" fill="#facc15" stroke="#eab308" stroke-width="3"/><path d="M26 34 Q34 20 50 17" stroke="#fef9c3" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
      <path d="M28 48 q8 6 16 0 M56 48 q8 6 16 0" stroke="${INK}" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <ellipse cx="50" cy="70" rx="6" ry="4" fill="#7f1d1d"/>
      <path class="f-bubble" d="M60 66 a6 6 0 1 0 0.1 0" fill="#bae6fd" opacity=".7"/></g>
    <text class="f-zzz" x="70" y="30" font-size="18" font-weight="900" fill="#c4b5fd" font-family="Arial">Z</text>
    <text class="f-zzz" x="80" y="20" font-size="13" font-weight="900" fill="#c4b5fd" font-family="Arial" style="animation-delay:-.8s">z</text>`,
  },
  {
    id: 'e-fire',
    name: 'Alev Aldım',
    color: '#f97316',
    svg: `<g class="f-flame" style="transform-origin:50% 100%">
      <path d="M50 94 C22 92 16 64 30 46 C30 58 38 60 40 56 C34 38 46 22 58 8 C58 28 78 34 80 58 C82 78 70 92 50 94 Z" fill="#f97316"/>
      <path d="M50 92 C34 90 32 74 40 64 C42 72 48 72 48 68 C46 58 52 48 60 42 C60 56 70 62 68 76 C66 86 60 92 50 92 Z" fill="#fde047"/></g>
    ${eyes(70, 8, 4)}
    <path d="M44 80 Q50 86 56 80" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`,
  },
  {
    id: 'e-party',
    name: 'Kutlama',
    color: '#f472b6',
    svg: `<g class="f-tilt"><path d="M14 90 L34 40 L64 70 Z" fill="#a855f7" stroke="#7e22ce" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M22 70 L44 80 M28 56 L52 70" stroke="#fde047" stroke-width="4" stroke-linecap="round"/></g>
    <g class="f-confetti"><rect x="52" y="22" width="7" height="4" rx="1" fill="#22d3ee" transform="rotate(30 55 24)"/><circle cx="70" cy="30" r="3.5" fill="#fde047"/>
      <rect x="66" y="12" width="7" height="4" rx="1" fill="#f43f5e" transform="rotate(-20 69 14)"/><circle cx="84" cy="46" r="3" fill="#4ade80"/>
      <rect x="78" y="22" width="8" height="4" rx="1" fill="#f472b6" transform="rotate(60 82 24)"/><circle cx="58" cy="8" r="2.6" fill="#fb923c"/>
      <path d="M88 32 l2 4 l4 1 l-4 1 l-2 4 l-2 -4 l-4 -1 l4 -1 Z" fill="#fff"/></g>`,
  },
  {
    id: 'e-trophy',
    name: 'Altın Kupa',
    color: '#fbbf24',
    svg: `<g class="f-twinkle"><path d="M16 22 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#fff"/></g>
    <g class="f-twinkle" style="animation-delay:-.7s"><path d="M84 16 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#fde68a"/></g>
    <g class="f-bob"><path d="M28 22 H72 V40 Q72 64 50 66 Q28 64 28 40 Z" fill="#fbbf24" stroke="#b45309" stroke-width="3"/>
      <path d="M28 28 H16 Q16 46 30 48 M72 28 H84 Q84 46 70 48" stroke="#b45309" stroke-width="4" fill="none"/>
      <rect x="44" y="66" width="12" height="12" fill="#d97706"/><rect x="32" y="78" width="36" height="10" rx="3" fill="#92400e"/>
      <path d="M50 30 l3.5 7 l7.5 1 l-5.5 5 l1.5 7.5 l-7 -4 l-7 4 l1.5 -7.5 l-5.5 -5 l7.5 -1 Z" fill="#fef3c7"/></g>`,
  },
];

for (const f of FACES) localized(f, { name: `arena.face.${f.id}` });

const BY_ID = new Map(FACES.map((f) => [f.id, f]));

export function faceDef(value: string | null | undefined): FaceDef | null {
  if (!value || !value.startsWith(FACE_PREFIX)) return null;
  return BY_ID.get(value.slice(FACE_PREFIX.length)) ?? null;
}

/** Full SVG markup for an animated avatar value, or null for emoji avatars. */
export function faceSvg(value: string | null | undefined): string | null {
  const def = faceDef(value);
  if (!def) return null;
  return `<svg class="pa-svg" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-label="${def.name}">${def.svg}</svg>`;
}

/** For plain text (toasts, share text): emoji as is, animated avatars dropped. */
export function avatarText(value: string | null | undefined): string {
  return value && !value.startsWith(FACE_PREFIX) && !value.startsWith('art:') ? value : '';
}

export const ALL_FACES = FACES;

/** Shared animation styles (component uses ViewEncapsulation.None; everything is pa-/f- prefixed). */
export const FACE_CSS = `
.pa-face { display: inline-block; width: 1.2em; height: 1.2em; vertical-align: -0.22em; line-height: 0; }
.pa-face.fill { width: 100%; height: 100%; vertical-align: top; }
.pa-face .pa-svg { width: 100%; height: 100%; overflow: visible; display: block; }
.pa-svg g, .pa-svg circle, .pa-svg ellipse, .pa-svg path { transform-box: fill-box; }
.pa-svg .f-bob { animation: f-bob 2s ease-in-out infinite; }
.pa-svg .f-float { animation: f-float 2.6s ease-in-out infinite; }
.pa-svg .f-squish { transform-origin: 50% 100%; animation: f-squish 1.4s ease-in-out infinite; }
.pa-svg .f-tilt { transform-origin: 50% 90%; animation: f-tilt 2.6s ease-in-out infinite; }
.pa-svg .f-blink { transform-origin: center; animation: f-blink 3.2s infinite; }
.pa-svg .f-ear-l { transform-origin: 70% 100%; animation: f-ear-l 2.4s ease-in-out infinite; }
.pa-svg .f-ear-r { transform-origin: 30% 100%; animation: f-ear-r 2.4s ease-in-out infinite; }
.pa-svg .f-wave { animation: f-wave 1.3s ease-in-out infinite; }
.pa-svg .f-flap { animation: f-flap 0.9s ease-in-out infinite; }
.pa-svg .f-glow { animation: f-glow 1s ease-in-out infinite; }
.pa-svg .f-flame { transform-origin: 0% 100%; animation: f-flame 0.45s ease-in-out infinite alternate; }
.pa-svg .f-twinkle { transform-origin: center; animation: f-twinkle 1.4s ease-in-out infinite; }
.pa-svg .f-breath { transform-origin: 0% 60%; animation: f-breath 2.8s ease-out infinite; }
.pa-svg .f-smoke { transform-origin: center; animation: f-smoke 2.2s ease-out infinite; }
/* Hover a face (market, lobby): it gets excited. */
.pa-face:hover .pa-svg .f-bob, .pa-face:hover .pa-svg .f-float, .pa-face:hover .pa-svg .f-squish, .pa-face:hover .pa-svg .f-tilt { animation-duration: 0.7s; }
@keyframes f-bob {
  0%, 100% { transform: translateY(0) scale(1, 1); }
  30% { transform: translateY(-7px) scale(0.97, 1.04); }
  50% { transform: translateY(0) scale(1.06, 0.94); }
  65% { transform: translateY(-2px) scale(1, 1); }
}
@keyframes f-float { 0%, 100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-10px) rotate(4deg); } }
@keyframes f-squish {
  0%, 100% { transform: scale(1, 1) translateY(0); }
  25% { transform: scale(1.16, 0.84) translateY(0); }
  55% { transform: scale(0.9, 1.12) translateY(-9px); }
  80% { transform: scale(1.05, 0.95) translateY(0); }
}
@keyframes f-tilt { 0%, 100% { transform: rotate(-10deg); } 50% { transform: rotate(10deg) translateY(-3px); } }
@keyframes f-blink { 0%, 44%, 50%, 100% { transform: scaleY(1); } 47% { transform: scaleY(0.08); } }
@keyframes f-ear-l { 0%, 55%, 100% { transform: rotate(0); } 65% { transform: rotate(-24deg); } 75% { transform: rotate(10deg); } 85% { transform: rotate(-8deg); } }
@keyframes f-ear-r { 0%, 45%, 100% { transform: rotate(0); } 55% { transform: rotate(24deg); } 65% { transform: rotate(-10deg); } 75% { transform: rotate(8deg); } }
@keyframes f-wave { 0%, 100% { transform: rotate(-16deg); } 50% { transform: rotate(16deg); } }
@keyframes f-flap { 0%, 100% { transform: rotate(0); } 50% { transform: rotate(-32deg); } }
@keyframes f-glow { 0%, 100% { opacity: 1; transform: scale(1.15); } 50% { opacity: 0.3; transform: scale(0.85); } }
@keyframes f-flame { from { transform: scale(0.8) rotate(-8deg); opacity: 0.75; } to { transform: scale(1.15) rotate(6deg); opacity: 1; } }
@keyframes f-twinkle { 0%, 100% { transform: scale(0.3) rotate(0); opacity: 0.2; } 50% { transform: scale(1.3) rotate(90deg); opacity: 1; } }
@keyframes f-breath {
  0%, 40% { transform: scale(0, 0.3); opacity: 0; }
  50% { transform: scale(1.15, 1.1); opacity: 1; }
  58% { transform: scale(0.92, 0.95); opacity: 1; }
  66% { transform: scale(1.08, 1.05); opacity: 1; }
  80%, 100% { transform: scale(1.25, 0.6) translateX(6px); opacity: 0; }
}
@keyframes f-smoke {
  0% { transform: translateY(0) scale(0.5); opacity: 0; }
  20% { opacity: 0.9; }
  100% { transform: translateY(-26px) scale(2); opacity: 0; }
}
.pa-svg .f-beat { transform-origin: center; animation: f-beat 1s ease-in-out infinite; }
.pa-svg .f-shake { transform-origin: 50% 60%; animation: f-shake 0.5s ease-in-out infinite; }
.pa-svg .f-tear-l { transform-origin: center; animation: f-tear-l 0.9s ease-out infinite; }
.pa-svg .f-tear-r { transform-origin: center; animation: f-tear-r 0.9s ease-out infinite; }
.pa-svg .f-gasp { transform-origin: center; animation: f-gasp 1.2s ease-in-out infinite; }
.pa-svg .f-sweat { transform-origin: center; animation: f-drop 1.6s ease-in infinite; }
.pa-svg .f-shades { animation: f-shades 3s ease-in-out infinite; }
.pa-svg .f-drop { transform-origin: center; animation: f-drop 0.9s ease-in infinite; }
.pa-svg .f-zzz { transform-box: fill-box; transform-origin: center; animation: f-zzz 2s ease-out infinite; }
.pa-svg .f-bubble { transform-origin: 0% 50%; animation: f-gasp 2s ease-in-out infinite; }
.pa-svg .f-confetti { transform-origin: 0% 100%; animation: f-confetti 1.6s ease-out infinite; }
.pa-svg .f-shine { animation: f-shine 2.4s ease-in-out infinite; }
@keyframes f-beat { 0%, 40%, 100% { transform: scale(1); } 15% { transform: scale(1.18); } 28% { transform: scale(0.95); } }
@keyframes f-shake { 0%, 100% { transform: rotate(-7deg) translateY(0); } 50% { transform: rotate(7deg) translateY(-3px); } }
@keyframes f-tear-l { 0% { transform: translate(0, 0) scale(0.6); opacity: 0; } 30% { opacity: 1; } 100% { transform: translate(-14px, 12px) scale(1); opacity: 0; } }
@keyframes f-tear-r { 0% { transform: translate(0, 0) scale(0.6); opacity: 0; } 30% { opacity: 1; } 100% { transform: translate(14px, 12px) scale(1); opacity: 0; } }
@keyframes f-gasp { 0%, 100% { transform: scale(0.8, 0.7); } 50% { transform: scale(1.1, 1.2); } }
@keyframes f-shades { 0%, 15% { transform: translateY(-40px); opacity: 0; } 35%, 85% { transform: translateY(0); opacity: 1; } 100% { transform: translateY(0); opacity: 1; } }
@keyframes f-drop { 0% { transform: translateY(-4px) scale(0.6); opacity: 0; } 25% { opacity: 1; } 100% { transform: translateY(14px) scale(1); opacity: 0; } }
@keyframes f-zzz { 0% { transform: translate(-6px, 10px) scale(0.5); opacity: 0; } 30% { opacity: 1; } 100% { transform: translate(8px, -14px) scale(1.2); opacity: 0; } }
@keyframes f-confetti { 0% { transform: scale(0.2) rotate(-20deg); opacity: 0; } 30% { opacity: 1; } 70% { transform: scale(1.1) rotate(5deg); opacity: 1; } 100% { transform: scale(1.25) translateY(6px) rotate(10deg); opacity: 0; } }
@keyframes f-shine { 0%, 50% { transform: translateX(-30px) skewX(-20deg); opacity: 0; } 60% { opacity: 0.6; } 90%, 100% { transform: translateX(46px) skewX(-20deg); opacity: 0; } }
.pa-emoji { display: inline-block; transform-origin: 50% 85%; animation: pa-emoji 2.3s ease-in-out infinite; }
.pa-emoji:hover { animation-duration: 0.7s; }
@keyframes pa-emoji {
  0%, 100% { transform: translateY(0) rotate(-6deg) scale(1); }
  30% { transform: translateY(-12%) rotate(6deg) scale(1.04, 0.97); }
  55% { transform: translateY(0) rotate(0) scale(1.06, 0.94); }
}
@media (prefers-reduced-motion: reduce) { .pa-svg *, .pa-emoji { animation: none !important; } }
`;
