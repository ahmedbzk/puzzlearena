import { Rng, subSeed } from '../../games/jigsaw/core/rng';
import { localized } from '../i18n/i18n.service';

/**
 * Procedurally painted puzzle pictures.
 *
 * They need no image licensing, are reproducible from a seed (so every
 * player in a match gets exactly the same picture) and can be rendered at any
 * resolution, including small menu thumbnails.
 */

export type ArtThemeId =
  | 'sunset'
  | 'aurora'
  | 'crystal'
  | 'synthwave'
  | 'cappadocia'
  | 'reef'
  | 'nightcity'
  | 'autumn'
  | 'desert'
  | 'lavender'
  | 'galaxy';

export interface ArtTheme {
  id: ArtThemeId;
  name: string;
  description: string;
}

export const ART_THEMES: ArtTheme[] = (
  [
  { id: 'sunset', name: 'Gün Batımı', description: 'Katmanlı dağlar ve göl' },
  { id: 'aurora', name: 'Kutup Işıkları', description: 'Karlı orman ve aurora' },
  { id: 'crystal', name: 'Kristal', description: 'Renkli low-poly desen' },
  { id: 'synthwave', name: 'Neon Şehir', description: 'Retro gece manzarası' },
  { id: 'cappadocia', name: 'Kapadokya', description: 'Gün doğumunda peri bacaları ve balonlar' },
  { id: 'reef', name: 'Mercan Resifi', description: 'Rengarenk mercanlar ve balıklar' },
  { id: 'nightcity', name: 'Gece Şehri', description: 'Işıklı gökdelenler ve su yansımaları' },
  { id: 'autumn', name: 'Sonbahar Ormanı', description: 'Yapraklı patika ve kızıl ağaçlar' },
  { id: 'desert', name: 'Çöl Gecesi', description: 'Ay ışığında kum tepeleri ve kervan' },
  { id: 'lavender', name: 'Lavanta Tarlası', description: 'Mor sıralar, tepeler ve çiftlik evi' },
  { id: 'galaxy', name: 'Galaksi', description: 'Sarmal galaksi, bulutsular ve gezegenler' },
  ] as ArtTheme[]
).map((t) => localized(t, { name: `art.${t.id}.name`, description: `art.${t.id}.desc` }));

export function createArtCanvas(width: number, height: number, theme: ArtThemeId, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d')!;
  const rng = new Rng(subSeed(seed, 100));
  switch (theme) {
    case 'sunset':
      paintSunset(ctx, canvas.width, canvas.height, rng);
      break;
    case 'aurora':
      paintAurora(ctx, canvas.width, canvas.height, rng);
      break;
    case 'crystal':
      paintCrystal(ctx, canvas.width, canvas.height, rng);
      break;
    case 'synthwave':
      paintSynthwave(ctx, canvas.width, canvas.height, rng);
      break;
    case 'cappadocia':
      paintCappadocia(ctx, canvas.width, canvas.height, rng);
      break;
    case 'reef':
      paintReef(ctx, canvas.width, canvas.height, rng);
      break;
    case 'nightcity':
      paintNightCity(ctx, canvas.width, canvas.height, rng);
      break;
    case 'autumn':
      paintAutumn(ctx, canvas.width, canvas.height, rng);
      break;
    case 'desert':
      paintDesert(ctx, canvas.width, canvas.height, rng);
      break;
    case 'lavender':
      paintLavender(ctx, canvas.width, canvas.height, rng);
      break;
    case 'galaxy':
      paintGalaxy(ctx, canvas.width, canvas.height, rng);
      break;
  }
  return canvas;
}

/** Draws any image "cover"-cropped into a canvas of the given size. */
export function coverImageToCanvas(img: CanvasImageSource & { width: number; height: number }, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d')!;
  const scale = Math.max(width / img.width, height / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
  return canvas;
}

// ---------------------------------------------------------------- helpers

type Ctx = CanvasRenderingContext2D;

function vGradient(ctx: Ctx, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Like mix() but returns a hex colour so the result can be mixed again. */
function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return '#' + ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** 1D midpoint-displacement ridge line, returns y for each x step. */
function ridge(rng: Rng, segments: number, roughness: number): number[] {
  const n = 1 << Math.ceil(Math.log2(segments));
  const pts = new Array(n + 1).fill(0);
  pts[0] = rng.range(-1, 1);
  pts[n] = rng.range(-1, 1);
  let step = n;
  let amp = 1;
  while (step > 1) {
    const half = step / 2;
    for (let i = half; i < n; i += step) {
      pts[i] = (pts[i - half] + pts[i + half]) / 2 + rng.range(-amp, amp);
    }
    amp *= roughness;
    step = half;
  }
  return pts;
}

function stars(ctx: Ctx, w: number, h: number, rng: Rng, count: number, maxY: number): void {
  for (let i = 0; i < count; i++) {
    const x = rng.next() * w;
    const y = rng.next() ** 1.6 * maxY;
    const r = rng.range(0.4, 1.6) * (w / 1600);
    ctx.globalAlpha = rng.range(0.3, 1) * (1 - y / maxY);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

function pine(ctx: Ctx, x: number, baseY: number, height: number, color: string): void {
  const w = height * 0.38;
  ctx.fillStyle = color;
  ctx.beginPath();
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const ty = baseY - (height * i) / tiers;
    const tw = w * (1 - i / (tiers + 1));
    ctx.moveTo(x - tw, ty);
    ctx.lineTo(x, ty - height * 0.45);
    ctx.lineTo(x + tw, ty);
  }
  ctx.fill();
  ctx.fillRect(x - w * 0.06, baseY - 2, w * 0.12, height * 0.08);
}

// ---------------------------------------------------------------- themes

function paintSunset(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const palettes = [
    { sky: ['#140c2e', '#4a1f63', '#c94b6d', '#f59e5b', '#fde7a8'], mtFar: '#d6788a', mtNear: '#2a1037' },
    { sky: ['#0b1433', '#28407a', '#d0607a', '#f8a65c', '#ffe3a3'], mtFar: '#8f7ab8', mtNear: '#151a3a' },
    { sky: ['#1d0b26', '#6b1f4f', '#e2574c', '#f6a043', '#fff0b3'], mtFar: '#e08a6e', mtNear: '#2e0d25' },
  ];
  const pal = rng.pick(palettes);
  const horizon = h * 0.64;

  ctx.fillStyle = vGradient(ctx, 0, horizon, pal.sky.map((c, i) => [i / (pal.sky.length - 1), c] as [number, string]));
  ctx.fillRect(0, 0, w, horizon);
  stars(ctx, w, h, rng, 260, horizon * 0.45);

  const sunX = w * rng.range(0.28, 0.72);
  const sunY = horizon - h * 0.1;
  glow(ctx, sunX, sunY, w * 0.32, 'rgba(255,170,90,0.55)');
  ctx.fillStyle = vGradient(ctx, sunY - w * 0.07, sunY + w * 0.07, [
    [0, '#fff6c9'],
    [1, '#ffb15e'],
  ]);
  ctx.beginPath();
  ctx.arc(sunX, sunY, w * 0.065, 0, Math.PI * 2);
  ctx.fill();

  // Soft clouds
  for (let i = 0; i < 9; i++) {
    const cx = rng.next() * w;
    const cy = rng.range(0.15, 0.48) * h;
    ctx.globalAlpha = rng.range(0.08, 0.2);
    ctx.fillStyle = '#ffd7c2';
    for (let j = 0; j < 6; j++) {
      ctx.beginPath();
      ctx.ellipse(cx + rng.range(-1, 1) * w * 0.06, cy + rng.range(-1, 1) * h * 0.01, w * rng.range(0.04, 0.1), h * rng.range(0.008, 0.02), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Mountain layers, far → near
  const layers = 5;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const base = horizon - h * (0.26 - t * 0.2);
    const amp = h * (0.12 - t * 0.05);
    const pts = ridge(rng, 128, 0.55);
    ctx.fillStyle = mix(pal.mtFar, pal.mtNear, t);
    ctx.beginPath();
    ctx.moveTo(0, horizon + 1);
    for (let i = 0; i < pts.length; i++) ctx.lineTo((i / (pts.length - 1)) * w, base + pts[i] * amp);
    ctx.lineTo(w, horizon + 1);
    ctx.fill();
    // atmospheric haze
    ctx.fillStyle = vGradient(ctx, base - amp, horizon, [
      [0, 'rgba(255,190,150,0)'],
      [1, `rgba(255,190,150,${0.18 * (1 - t)})`],
    ]);
    ctx.fill();
  }

  // Lake with reflection
  ctx.save();
  ctx.translate(0, horizon * 2);
  ctx.scale(1, -1);
  ctx.globalAlpha = 0.55;
  ctx.drawImage(ctx.canvas, 0, horizon - (h - horizon), w, h - horizon, 0, horizon - (h - horizon), w, h - horizon);
  ctx.restore();
  ctx.fillStyle = vGradient(ctx, horizon, h, [
    [0, 'rgba(30,15,50,0.35)'],
    [1, 'rgba(10,5,25,0.85)'],
  ]);
  ctx.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < 140; i++) {
    const y = horizon + rng.next() ** 1.5 * (h - horizon);
    const x = sunX + rng.range(-1, 1) * w * 0.18 * (1 + (y - horizon) / h);
    ctx.fillStyle = `rgba(255,200,130,${rng.range(0.1, 0.45)})`;
    ctx.fillRect(x, y, rng.range(10, 60) * (w / 1600), 1.5 * (w / 1600));
  }

  // Foreground pines on both shores
  for (let i = 0; i < 26; i++) {
    const side = i % 2 === 0 ? rng.range(0, 0.2) : rng.range(0.82, 1);
    pine(ctx, side * w, horizon + h * rng.range(0.01, 0.06), h * rng.range(0.1, 0.24), '#12081c');
  }
}

function paintAurora(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const horizon = h * 0.7;
  ctx.fillStyle = vGradient(ctx, 0, horizon, [
    [0, '#02040f'],
    [0.5, '#0a1a36'],
    [1, '#16416a'],
  ]);
  ctx.fillRect(0, 0, w, h);
  stars(ctx, w, h, rng, 520, horizon);

  // Aurora curtains
  const hues = [
    ['rgba(80,255,170,', 'rgba(60,200,255,'],
    ['rgba(120,255,140,', 'rgba(200,90,255,'],
    ['rgba(60,240,200,', 'rgba(90,140,255,'],
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let band = 0; band < 3; band++) {
    const [c1, c2] = rng.pick(hues);
    const baseY = h * rng.range(0.25, 0.45);
    const f1 = rng.range(1.5, 3.5);
    const f2 = rng.range(4, 8);
    const ph1 = rng.range(0, 6);
    const ph2 = rng.range(0, 6);
    const height = h * rng.range(0.18, 0.3);
    const step = Math.max(1, w / 700);
    for (let x = 0; x < w; x += step) {
      const u = x / w;
      const y = baseY + Math.sin(u * f1 * Math.PI + ph1) * h * 0.08 + Math.sin(u * f2 * Math.PI + ph2) * h * 0.025;
      const intensity = 0.5 + 0.5 * Math.sin(u * 23 + ph2) * Math.sin(u * 7 + ph1);
      const g = ctx.createLinearGradient(0, y, 0, y - height);
      g.addColorStop(0, `${c1}${0.0})`);
      g.addColorStop(0.05, `${c1}${0.32 * intensity})`);
      g.addColorStop(0.4, `${c2}${0.12 * intensity})`);
      g.addColorStop(1, `${c2}0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x, y - height, step + 0.5, height + 2);
    }
  }
  ctx.restore();

  // Moon
  const mx = w * rng.range(0.1, 0.9);
  const my = h * rng.range(0.1, 0.2);
  glow(ctx, mx, my, w * 0.08, 'rgba(200,220,255,0.5)');
  ctx.fillStyle = '#eef3ff';
  ctx.beginPath();
  ctx.arc(mx, my, w * 0.022, 0, Math.PI * 2);
  ctx.fill();

  // Snowy mountains
  for (let l = 0; l < 3; l++) {
    const t = l / 2;
    const base = horizon - h * (0.14 - t * 0.08);
    const amp = h * (0.13 - t * 0.04);
    const pts = ridge(rng, 128, 0.58);
    const path = new Path2D();
    path.moveTo(0, h);
    for (let i = 0; i < pts.length; i++) path.lineTo((i / (pts.length - 1)) * w, base + pts[i] * amp);
    path.lineTo(w, h);
    path.closePath();
    ctx.fillStyle = vGradient(ctx, base - amp, horizon, [
      [0, mix('#dfe9ff', '#9fb6d9', t)],
      [1, mix('#5a7aa8', '#223a5e', t)],
    ]);
    ctx.fill(path);
    // Light from the left
    ctx.save();
    ctx.clip(path);
    ctx.fillStyle = 'rgba(10,20,50,0.25)';
    for (let i = 1; i < pts.length - 1; i++) {
      if (pts[i + 1] < pts[i]) continue;
      const x = (i / (pts.length - 1)) * w;
      ctx.beginPath();
      ctx.moveTo(x, base + pts[i] * amp);
      ctx.lineTo(x + w / pts.length, base + pts[i + 1] * amp);
      ctx.lineTo(x + w * 0.02, h);
      ctx.lineTo(x - w * 0.01, h);
      ctx.fill();
    }
    ctx.restore();
  }

  // Snow ground
  ctx.fillStyle = vGradient(ctx, horizon, h, [
    [0, '#c9d8f0'],
    [1, '#7f97c0'],
  ]);
  ctx.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rng.range(0.2, 0.7)})`;
    ctx.fillRect(rng.next() * w, horizon + rng.next() * (h - horizon), 2 * (w / 1600), 2 * (w / 1600));
  }

  // Forest
  const trees = 70;
  for (let i = 0; i < trees; i++) {
    const depth = rng.next();
    const x = rng.next() * w;
    const baseY = horizon + depth * (h - horizon) * 0.9 + h * 0.02;
    pine(ctx, x, baseY, h * (0.06 + depth * 0.2), mix('#1d3352', '#06101f', depth));
  }

  // Cabin light
  const cx = w * rng.range(0.25, 0.75);
  const cy = horizon + h * 0.12;
  ctx.fillStyle = '#2a1a14';
  ctx.fillRect(cx - w * 0.03, cy - h * 0.04, w * 0.06, h * 0.04);
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.036, cy - h * 0.04);
  ctx.lineTo(cx, cy - h * 0.075);
  ctx.lineTo(cx + w * 0.036, cy - h * 0.04);
  ctx.fillStyle = '#e8eefc';
  ctx.fill();
  ctx.fillStyle = '#ffc861';
  ctx.fillRect(cx - w * 0.012, cy - h * 0.028, w * 0.01, h * 0.014);
  ctx.fillRect(cx + w * 0.006, cy - h * 0.028, w * 0.01, h * 0.014);
  glow(ctx, cx, cy - h * 0.02, w * 0.07, 'rgba(255,190,90,0.45)');
}

function paintCrystal(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const palettes = [
    ['#ff5f6d', '#ffc371', '#47cacc', '#5b3cc4'],
    ['#00c6ff', '#7f00ff', '#ff4ecd', '#ffd36e'],
    ['#11998e', '#38ef7d', '#f9d423', '#ff4e50'],
    ['#fc466b', '#3f5efb', '#22d1ee', '#fbd786'],
  ];
  const pal = rng.pick(palettes);
  const nx = 18;
  const ny = Math.round(nx * (h / w));
  const pts: { x: number; y: number }[][] = [];
  for (let j = 0; j <= ny; j++) {
    pts[j] = [];
    for (let i = 0; i <= nx; i++) {
      const edgeX = i === 0 || i === nx;
      const edgeY = j === 0 || j === ny;
      pts[j][i] = {
        x: (i / nx) * w + (edgeX ? 0 : rng.range(-0.38, 0.38) * (w / nx)),
        y: (j / ny) * h + (edgeY ? 0 : rng.range(-0.38, 0.38) * (h / ny)),
      };
    }
  }
  const angle = rng.range(0, Math.PI * 2);
  const blobs = Array.from({ length: 4 }, () => ({ x: rng.next() * w, y: rng.next() * h, r: rng.range(0.3, 0.6) * w }));

  const colorAt = (x: number, y: number): string => {
    const u = ((x - w / 2) * Math.cos(angle) + (y - h / 2) * Math.sin(angle)) / Math.hypot(w, h) + 0.5;
    const seg = Math.min(pal.length - 2, Math.max(0, Math.floor(u * (pal.length - 1))));
    const local = Math.min(1, Math.max(0, u * (pal.length - 1) - seg));
    let col = hexToRgb(pal[seg]).map((v, k) => v + (hexToRgb(pal[seg + 1])[k] - v) * local);
    let light = 0;
    for (const b of blobs) light += Math.max(0, 1 - Math.hypot(x - b.x, y - b.y) / b.r) * 0.35;
    const jitter = rng.range(-0.12, 0.12);
    col = col.map((v) => Math.max(0, Math.min(255, v * (0.75 + light + jitter))));
    return `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
  };

  const tri = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
    const color = colorAt((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p00 = pts[j][i];
      const p10 = pts[j][i + 1];
      const p01 = pts[j + 1][i];
      const p11 = pts[j + 1][i + 1];
      if ((i + j) % 2 === 0) {
        tri(p00, p10, p11);
        tri(p00, p11, p01);
      } else {
        tri(p00, p10, p01);
        tri(p10, p11, p01);
      }
    }
  }

  // Thin facet highlights
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = Math.max(1, w / 1600);
  for (let j = 0; j <= ny; j++) {
    ctx.beginPath();
    for (let i = 0; i <= nx; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, pts[j][i].x, pts[j][i].y);
    ctx.stroke();
  }

  // Floating gems
  for (let i = 0; i < 7; i++) {
    const x = rng.next() * w;
    const y = rng.next() * h;
    const r = rng.range(0.02, 0.06) * w;
    glow(ctx, x, y, r * 3, 'rgba(255,255,255,0.25)');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng.range(0, Math.PI));
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = Math.max(1.5, w / 900);
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.7, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function paintSynthwave(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const horizon = h * 0.6;
  ctx.fillStyle = vGradient(ctx, 0, horizon, [
    [0, '#090221'],
    [0.55, '#3b0a5c'],
    [1, '#ff3d81'],
  ]);
  ctx.fillRect(0, 0, w, horizon);
  stars(ctx, w, h, rng, 300, horizon * 0.6);

  // Striped retro sun
  const sx = w * rng.range(0.35, 0.65);
  const sr = w * 0.15;
  const sy = horizon - sr * 0.35;
  glow(ctx, sx, sy, sr * 2.2, 'rgba(255,80,160,0.5)');
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = vGradient(ctx, sy - sr, sy + sr, [
    [0, '#ffe66d'],
    [0.5, '#ff8a5c'],
    [1, '#ff2e88'],
  ]);
  ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 7; i++) {
    const y = sy + sr * (0.05 + i * 0.14);
    ctx.fillRect(sx - sr, y, sr * 2, sr * (0.02 + i * 0.012));
  }
  ctx.restore();

  // Skyline layers
  const layers = [
    { color: '#2a0b45', min: 0.08, max: 0.22, lit: 0.12 },
    { color: '#1a0630', min: 0.1, max: 0.32, lit: 0.22 },
    { color: '#0d021c', min: 0.05, max: 0.2, lit: 0.3 },
  ];
  for (const layer of layers) {
    let x = -rng.range(0, w * 0.05);
    while (x < w) {
      const bw = rng.range(0.03, 0.08) * w;
      const bh = rng.range(layer.min, layer.max) * h;
      const top = horizon - bh;
      ctx.fillStyle = layer.color;
      ctx.fillRect(x, top, bw, bh);
      if (rng.next() < 0.3) ctx.fillRect(x + bw * 0.45, top - h * 0.03, bw * 0.06, h * 0.03);
      const win = Math.max(3, w * 0.006);
      for (let wy = top + win * 1.5; wy < horizon - win; wy += win * 2.2) {
        for (let wx = x + win; wx < x + bw - win; wx += win * 2) {
          if (rng.next() < layer.lit) {
            ctx.fillStyle = rng.pick(['#ffd166', '#5ef2ff', '#ff6bd6', '#fff3c4']);
            ctx.globalAlpha = rng.range(0.5, 1);
            ctx.fillRect(wx, wy, win, win * 1.2);
            ctx.globalAlpha = 1;
          }
        }
      }
      x += bw + rng.range(0, 0.01) * w;
    }
  }

  // Neon grid floor
  ctx.fillStyle = vGradient(ctx, horizon, h, [
    [0, '#1b0433'],
    [1, '#05010d'],
  ]);
  ctx.fillRect(0, horizon, w, h - horizon);
  ctx.save();
  ctx.strokeStyle = '#ff3df2';
  ctx.shadowColor = '#ff3df2';
  ctx.shadowBlur = 12 * (w / 1600);
  ctx.lineWidth = 2 * (w / 1600);
  const vp = { x: w / 2, y: horizon };
  for (let i = -24; i <= 24; i++) {
    ctx.beginPath();
    ctx.moveTo(vp.x + i * w * 0.012, horizon);
    ctx.lineTo(vp.x + i * w * 0.12, h);
    ctx.stroke();
  }
  for (let i = 1; i < 14; i++) {
    const y = horizon + (h - horizon) * Math.pow(i / 13, 2.2);
    ctx.globalAlpha = 0.4 + 0.6 * (i / 13);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();
  glow(ctx, w / 2, horizon, w * 0.45, 'rgba(255,60,180,0.25)');

  // Neon sign
  ctx.save();
  ctx.font = `bold ${Math.round(w * 0.045)}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.shadowColor = '#5ef2ff';
  ctx.shadowBlur = 20 * (w / 1600);
  ctx.fillStyle = '#c9fbff';
  const signX = w * rng.range(0.2, 0.8);
  ctx.fillText(rng.pick(['ARENA', 'PUZZLE', 'NEON', '24/7', 'HOTEL']), signX, horizon - h * 0.36);
  ctx.restore();
}

// ---------------------------------------------------------------- Kapadokya

const BALLOON_COLORS = ['#e63946', '#f1c40f', '#2a9d8f', '#1d3557', '#f4a261', '#8e44ad', '#3498db', '#ff6b9a', '#2ecc71', '#fdfdfd', '#ff7f11', '#00b4d8'];

function balloon(ctx: Ctx, x: number, y: number, r: number, lightX: number, rng: Rng): void {
  const a = rng.pick(BALLOON_COLORS);
  let b = rng.pick(BALLOON_COLORS);
  if (b === a) b = a === '#fdfdfd' ? '#e63946' : '#fdfdfd';
  const c = rng.pick(BALLOON_COLORS);
  const gores = rng.int(5, 8) * 2;
  const pattern = rng.int(0, 2);
  const a0 = Math.PI * 0.78;
  const env = new Path2D();
  env.arc(x, y, r, a0, Math.PI * 2.22);
  env.quadraticCurveTo(x + r * 0.5, y + r * 1.05, x + r * 0.26, y + r * 1.3);
  env.lineTo(x - r * 0.26, y + r * 1.3);
  env.quadraticCurveTo(x - r * 0.5, y + r * 1.05, x + r * Math.cos(a0), y + r * Math.sin(a0));
  env.closePath();

  ctx.save();
  ctx.clip(env);
  for (let k = 0; k < gores; k++) {
    const x0 = x + r * 1.02 * Math.sin(-Math.PI / 2 + (Math.PI * k) / gores);
    const x1 = x + r * 1.02 * Math.sin(-Math.PI / 2 + (Math.PI * (k + 1)) / gores);
    ctx.fillStyle = pattern === 2 ? [a, b, c][k % 3] : k % 2 ? a : b;
    ctx.fillRect(x0 - 0.5, y - r - 1, x1 - x0 + 1, r * 2.4);
  }
  ctx.fillStyle = c;
  if (pattern === 0) {
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.95, r * 0.55, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // zig-zag belt
    const by = y + r * 0.22;
    ctx.beginPath();
    ctx.moveTo(x - r * 1.1, by);
    const teeth = 10;
    for (let i = 0; i <= teeth; i++) {
      const tx = x - r * 1.1 + (r * 2.2 * i) / teeth;
      ctx.lineTo(tx, by + (i % 2 ? r * 0.2 : 0));
    }
    ctx.lineTo(x + r * 1.1, by + r * 0.3);
    ctx.lineTo(x - r * 1.1, by + r * 0.3);
    ctx.fill();
  }
  const hx = x + Math.sign(lightX - x || 1) * r * 0.4;
  const g = ctx.createRadialGradient(hx, y - r * 0.35, r * 0.05, x, y, r * 1.5);
  g.addColorStop(0, 'rgba(255,240,210,0.5)');
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(30,10,40,0.6)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.7);
  ctx.restore();

  ctx.strokeStyle = 'rgba(55,30,25,0.9)';
  ctx.lineWidth = Math.max(1, r * 0.03);
  ctx.beginPath();
  ctx.moveTo(x - r * 0.24, y + r * 1.3);
  ctx.lineTo(x - r * 0.13, y + r * 1.56);
  ctx.moveTo(x + r * 0.24, y + r * 1.3);
  ctx.lineTo(x + r * 0.13, y + r * 1.56);
  ctx.stroke();
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(x - r * 0.14, y + r * 1.55, r * 0.28, r * 0.2);
  ctx.fillStyle = '#3e2414';
  ctx.fillRect(x - r * 0.14, y + r * 1.55, r * 0.28, r * 0.04);
  if (r > 30) glow(ctx, x, y + r * 1.35, r * 0.3, 'rgba(255,170,60,0.8)');
}

function fairyChimney(ctx: Ctx, x: number, baseY: number, hgt: number, wid: number, rock: string, cap: string, haze: string, hazeT: number, lightDir: number, rng: Rng): void {
  const neck = baseY - hgt * 0.8;
  const body = new Path2D();
  body.moveTo(x - wid * 0.5, baseY);
  body.bezierCurveTo(x - wid * 0.44, baseY - hgt * 0.35, x - wid * 0.17, neck + hgt * 0.22, x - wid * 0.12, neck);
  body.lineTo(x + wid * 0.12, neck);
  body.bezierCurveTo(x + wid * 0.17, neck + hgt * 0.22, x + wid * 0.44, baseY - hgt * 0.35, x + wid * 0.5, baseY);
  body.closePath();

  const r0 = mixHex(rock, haze, hazeT);
  const g = ctx.createLinearGradient(x - (wid / 2) * lightDir, 0, x + (wid / 2) * lightDir, 0);
  g.addColorStop(0, mixHex(r0, '#fff4dc', 0.35));
  g.addColorStop(0.45, r0);
  g.addColorStop(1, mixHex(r0, '#3a1f2e', 0.5 * (1 - hazeT)));
  ctx.fillStyle = g;
  ctx.fill(body);

  ctx.save();
  ctx.clip(body);
  // Strata
  let y = neck;
  while (y < baseY) {
    const bh = hgt * rng.range(0.03, 0.08);
    ctx.fillStyle = rng.next() < 0.5 ? `rgba(255,235,210,${rng.range(0.05, 0.18)})` : `rgba(90,40,40,${rng.range(0.05, 0.16)})`;
    ctx.fillRect(x - wid, y, wid * 2, bh);
    y += bh;
  }
  // Erosion grooves
  ctx.strokeStyle = `rgba(70,35,35,${0.3 * (1 - hazeT)})`;
  ctx.lineWidth = Math.max(1, wid * 0.015);
  const grooves = rng.int(3, 7);
  for (let i = 0; i < grooves; i++) {
    const gx = x + rng.range(-0.38, 0.38) * wid;
    const gy = neck + rng.range(0.05, 0.4) * hgt;
    ctx.beginPath();
    ctx.moveTo(gx * 0.7 + x * 0.3, gy);
    ctx.quadraticCurveTo(gx + rng.range(-0.05, 0.05) * wid, (gy + baseY) / 2, gx * 1.1 - x * 0.1, baseY);
    ctx.stroke();
  }
  // Cave dwellings
  if (hgt > 40 && rng.next() < 0.75) {
    const caves = rng.int(1, 4);
    ctx.fillStyle = mixHex('#2a1418', haze, hazeT * 0.8);
    for (let i = 0; i < caves; i++) {
      const cy = baseY - hgt * rng.range(0.15, 0.6);
      const span = (wid * 0.5 * (baseY - cy)) / hgt;
      const cx = x + rng.range(-0.55, 0.55) * span;
      const cw = wid * rng.range(0.05, 0.09);
      ctx.beginPath();
      ctx.moveTo(cx - cw / 2, cy + cw * 1.2);
      ctx.lineTo(cx - cw / 2, cy);
      ctx.arc(cx, cy, cw / 2, Math.PI, 0);
      ctx.lineTo(cx + cw / 2, cy + cw * 1.2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Basalt cap
  const c0 = mixHex(cap, haze, hazeT);
  const cg = ctx.createLinearGradient(x - wid * 0.25 * lightDir, 0, x + wid * 0.25 * lightDir, 0);
  cg.addColorStop(0, mixHex(c0, '#f0d8c0', 0.3));
  cg.addColorStop(1, mixHex(c0, '#1a0c10', 0.4 * (1 - hazeT)));
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(x - wid * 0.24, neck + hgt * 0.02);
  ctx.quadraticCurveTo(x - wid * 0.12, baseY - hgt * 0.95, x + wid * 0.01, baseY - hgt);
  ctx.quadraticCurveTo(x + wid * 0.14, baseY - hgt * 0.95, x + wid * 0.24, neck + hgt * 0.02);
  ctx.quadraticCurveTo(x, neck + hgt * 0.05, x - wid * 0.24, neck + hgt * 0.02);
  ctx.fill();
}

function paintCappadocia(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const s = w / 1600;
  const horizon = h * 0.52;
  ctx.fillStyle = vGradient(ctx, 0, horizon + h * 0.05, [
    [0, '#1d2b5e'],
    [0.3, '#5d4b8e'],
    [0.55, '#d0728a'],
    [0.78, '#f6a865'],
    [1, '#ffe3a6'],
  ]);
  ctx.fillRect(0, 0, w, h);
  stars(ctx, w, h, rng, 140, h * 0.2);

  const sunX = w * rng.range(0.2, 0.8);
  const sunY = horizon - h * 0.015;
  glow(ctx, sunX, sunY, w * 0.42, 'rgba(255,190,110,0.6)');
  ctx.fillStyle = '#fff3c8';
  ctx.beginPath();
  ctx.arc(sunX, sunY, w * 0.035, 0, Math.PI * 2);
  ctx.fill();

  // Streaky dawn clouds
  for (let i = 0; i < 60; i++) {
    const cy = h * rng.range(0.05, 0.42);
    const warm = cy / horizon;
    ctx.fillStyle = `hsla(${(330 + warm * 60) % 360},80%,${70 + warm * 12}%,${rng.range(0.12, 0.35)})`;
    ctx.beginPath();
    ctx.ellipse(rng.next() * w, cy, w * rng.range(0.03, 0.12), h * rng.range(0.004, 0.012), rng.range(-0.04, 0.04), 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant ridges
  for (let l = 0; l < 2; l++) {
    const pts = ridge(rng, 128, 0.6);
    const base = horizon - h * (0.03 - l * 0.02);
    ctx.fillStyle = mixHex('#b88aa8', '#a87088', l);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < pts.length; i++) ctx.lineTo((i / (pts.length - 1)) * w, base + pts[i] * h * 0.025);
    ctx.lineTo(w, h);
    ctx.fill();
  }

  const sortedBalloons = (n: number, rMin: number, rMax: number, yMin: number, yMax: number) => {
    const list = Array.from({ length: n }, () => ({ x: rng.next() * w, y: h * rng.range(yMin, yMax), r: w * rng.range(rMin, rMax) }));
    list.sort((p, q) => p.r - q.r);
    for (const bl of list) balloon(ctx, bl.x, bl.y, bl.r, sunX, rng);
  };
  sortedBalloons(26, 0.004, 0.011, 0.06, 0.46);

  const haze = '#d9a3ac';
  const rocks = ['#e8c39e', '#e9b29e', '#f2dcc0', '#dba46c', '#e3bfa0'];
  const caps = ['#6b4a48', '#7d5a4e', '#5a3e3e', '#8a6a5a'];
  const layers = [
    { ground: 0.565, hMin: 0.05, hMax: 0.12, n: 34, hazeT: 0.5 },
    { ground: 0.69, hMin: 0.12, hMax: 0.24, n: 16, hazeT: 0.22 },
    { ground: 0.9, hMin: 0.26, hMax: 0.5, n: 7, hazeT: 0 },
  ];
  layers.forEach((L, li) => {
    const pts = ridge(rng, 128, 0.6);
    const amp = h * (0.015 + li * 0.01);
    const groundAt = (x: number) => {
      const f = (x / w) * (pts.length - 1);
      const i = Math.max(0, Math.min(pts.length - 2, Math.floor(f)));
      const t = f - i;
      return h * L.ground + (pts[i] * (1 - t) + pts[i + 1] * t) * amp;
    };
    ctx.fillStyle = vGradient(ctx, h * L.ground - amp, h, [
      [0, mixHex('#d39a6a', haze, L.hazeT)],
      [1, mixHex('#9a5e3c', haze, L.hazeT)],
    ]);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 128) ctx.lineTo(x, groundAt(x));
    ctx.lineTo(w, h);
    ctx.fill();

    // Pebbles and soil streaks
    for (let i = 0; i < 500 + li * 300; i++) {
      const x = rng.next() * w;
      const gy = groundAt(x);
      const y = gy + rng.next() * (h - gy) * (li === 2 ? 1 : 0.6);
      const r = s * (1 + li * 1.5) * rng.range(0.5, 1.6);
      ctx.fillStyle = mixHex(rng.pick(['#f3d6b0', '#b9784a', '#8e5a3c', '#e7b98c', '#c98f6a']), haze, L.hazeT);
      ctx.fillRect(x, y, r * rng.range(1, 4), r);
    }

    // Chimneys, grouped in clusters
    const list: { x: number; base: number; hgt: number; wid: number }[] = [];
    const clusters = Math.max(2, Math.round(L.n / 4));
    for (let c = 0; c < clusters; c++) {
      const cx = rng.next() * w;
      const spread = w * rng.range(0.04, 0.12);
      const n = Math.round(L.n / clusters);
      for (let i = 0; i < n; i++) {
        const x = cx + rng.range(-1, 1) * spread;
        const hgt = h * rng.range(L.hMin, L.hMax);
        list.push({ x, base: groundAt(x) + h * rng.range(0.005, 0.03), hgt, wid: hgt * rng.range(0.38, 0.62) });
      }
    }
    list.sort((p, q) => p.base - q.base);
    for (const c of list) {
      fairyChimney(ctx, c.x, c.base, c.hgt, c.wid, rng.pick(rocks), rng.pick(caps), haze, L.hazeT, sunX < c.x ? 1 : -1, rng);
    }

    // Bushes and poplars on the valley floor
    const bushes = 260 + li * 200;
    for (let i = 0; i < bushes; i++) {
      const x = rng.next() * w;
      const y = groundAt(x) + rng.next() * (h - groundAt(x)) * (li === 2 ? 1 : 0.5) + h * 0.01;
      const r = s * (1.5 + li * 2.5) * rng.range(0.6, 1.6);
      ctx.fillStyle = mixHex(rng.pick(['#4f6b2e', '#6b7d34', '#3d5a2a', '#8a8a3a', '#a06a3a']), haze, L.hazeT);
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.4, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 4 + li * 3; i++) {
      const x = rng.next() * w;
      const y = groundAt(x) + h * 0.01;
      const ph = h * (0.03 + li * 0.04) * rng.range(0.7, 1.3);
      ctx.fillStyle = mixHex(rng.pick(['#5d7a2e', '#c9a227', '#7a8f2e']), haze, L.hazeT);
      ctx.beginPath();
      ctx.ellipse(x, y - ph / 2, ph * 0.14, ph / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (li === 0) sortedBalloons(11, 0.014, 0.028, 0.05, 0.42);
    if (li === 1) sortedBalloons(5, 0.032, 0.048, 0.06, 0.36);
  });

  // Foreground grass and wildflowers
  ctx.lineWidth = Math.max(1, s * 1.4);
  for (let i = 0; i < 500; i++) {
    const x = rng.next() * w;
    const y = h * rng.range(0.92, 1.02);
    ctx.strokeStyle = rng.pick(['#6b7d34', '#8f8a3a', '#4f6b2e', '#b09048']);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rng.range(-4, 4) * s, y - 10 * s, x + rng.range(-8, 8) * s, y - rng.range(10, 26) * s);
    ctx.stroke();
  }
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rng.pick(['#ffffff', '#f7d046', '#e04f6a', '#b07ad8']);
    ctx.beginPath();
    ctx.arc(rng.next() * w, h * rng.range(0.93, 1), s * rng.range(1.5, 3), 0, Math.PI * 2);
    ctx.fill();
  }

  sortedBalloons(2, 0.06, 0.085, 0.1, 0.28);
}

// ---------------------------------------------------------------- Mercan Resifi

const CORAL_COLORS = ['#ff6f61', '#ff9f43', '#f368e0', '#ffd32a', '#ff4d6d', '#a55eea', '#26de81', '#fd79a8', '#e17055', '#00cec9', '#ff8fab', '#c56cf0'];

function coralBranch(ctx: Ctx, x: number, y: number, len: number, ang: number, width: number, depth: number, spread: number, rng: Rng): void {
  const x2 = x + Math.cos(ang) * len;
  const y2 = y + Math.sin(ang) * len;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + Math.cos(ang + 0.3) * len * 0.5, y + Math.sin(ang + 0.3) * len * 0.5, x2, y2);
  ctx.stroke();
  if (depth <= 0) return;
  const n = rng.next() < 0.3 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const na = ang + rng.range(-spread, spread) - (ang + Math.PI / 2) * 0.25;
    coralBranch(ctx, x2, y2, len * rng.range(0.62, 0.85), na, width * 0.72, depth - 1, spread, rng);
  }
}

function fish(ctx: Ctx, x: number, y: number, len: number, dir: number, kind: number, rng: Rng): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  const bh = len * [0.24, 0.28, 0.36, 0.42, 0.22][kind];
  const hue = rng.range(0, 360);
  const body = ['#ff7b1c', '#2357d9', '#ffd31a', '#f7e15a', `hsl(${hue},75%,58%)`][kind];
  const fin = ['#ff7b1c', '#16295e', '#ffc300', '#1f4fb4', `hsl(${(hue + 40) % 360},80%,50%)`][kind];
  const tail = ['#ff7b1c', '#ffd21f', '#ffc300', '#1f4fb4', fin][kind];

  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-len * 0.38, 0);
  ctx.lineTo(-len * 0.62, -bh * 0.85);
  ctx.quadraticCurveTo(-len * 0.52, 0, -len * 0.62, bh * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.28, -bh * 0.6);
  ctx.quadraticCurveTo(-len * 0.05, -bh * (kind === 3 ? 2.2 : 1.5), len * 0.15, -bh * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-len * 0.25, bh * 0.6);
  ctx.quadraticCurveTo(-len * 0.1, bh * (kind === 3 ? 2 : 1.3), len * 0.08, bh * 0.75);
  ctx.closePath();
  ctx.fill();

  const bp = new Path2D();
  bp.ellipse(0, 0, len * 0.45, bh, 0, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill(bp);
  ctx.save();
  ctx.clip(bp);
  if (kind === 0) {
    for (const sx of [0.22, -0.02, -0.28]) {
      ctx.fillStyle = '#111';
      ctx.fillRect(len * sx - len * 0.065, -bh, len * 0.13, bh * 2);
      ctx.fillStyle = '#fff';
      ctx.fillRect(len * sx - len * 0.045, -bh, len * 0.09, bh * 2);
    }
  } else if (kind === 1) {
    ctx.fillStyle = '#0d1a40';
    ctx.beginPath();
    ctx.ellipse(-len * 0.05, -bh * 0.35, len * 0.3, bh * 0.25, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 3) {
    ctx.fillStyle = '#1f4fb4';
    for (let i = -3; i <= 3; i++) ctx.fillRect(i * len * 0.11 - len * 0.025, -bh, len * 0.05, bh * 2);
  } else if (kind === 4 && rng.next() < 0.6) {
    ctx.fillStyle = `hsla(${(hue + 180) % 360},80%,60%,0.8)`;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(rng.range(-0.35, 0.3) * len, rng.range(-0.6, 0.6) * bh, len * 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const sg = ctx.createLinearGradient(0, -bh, 0, bh);
  sg.addColorStop(0, 'rgba(0,20,60,0.25)');
  sg.addColorStop(0.5, 'rgba(255,255,255,0)');
  sg.addColorStop(1, 'rgba(255,255,255,0.3)');
  ctx.fillStyle = sg;
  ctx.fillRect(-len * 0.5, -bh, len, bh * 2);
  ctx.restore();

  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(len * 0.28, -bh * 0.15, Math.max(1, len * 0.055), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(len * 0.29, -bh * 0.15, Math.max(0.6, len * 0.03), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintReef(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const s = w / 1600;
  ctx.fillStyle = vGradient(ctx, 0, h, [
    [0, '#8be6f2'],
    [0.22, '#2fb6d8'],
    [0.6, '#106fa8'],
    [1, '#0a3d6e'],
  ]);
  ctx.fillRect(0, 0, w, h);
  // Large soft colour variations in the water
  for (let i = 0; i < 8; i++) {
    glow(ctx, rng.next() * w, rng.next() * h * 0.7, w * rng.range(0.12, 0.3), rng.pick(['rgba(60,220,220,0.18)', 'rgba(70,120,255,0.18)', 'rgba(120,255,210,0.14)']));
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Light rays
  for (let i = 0; i < 10; i++) {
    const x0 = rng.next() * w;
    const bw = w * rng.range(0.015, 0.05);
    const slant = w * rng.range(0.05, 0.2);
    const len = h * rng.range(0.6, 1);
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, `rgba(220,255,255,${rng.range(0.1, 0.2)})`);
    g.addColorStop(1, 'rgba(220,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + bw, 0);
    ctx.lineTo(x0 + bw * 3 + slant, len);
    ctx.lineTo(x0 + slant, len);
    ctx.fill();
  }
  // Caustic net near the surface
  ctx.lineWidth = Math.max(1, s * 1.5);
  for (let i = 0; i < 90; i++) {
    const y0 = rng.next() ** 1.8 * h * 0.4;
    const f = rng.range(0.004, 0.012) / s;
    const ph = rng.range(0, 6);
    const amp = h * rng.range(0.004, 0.012);
    ctx.strokeStyle = `rgba(230,255,255,${rng.range(0.06, 0.2) * (1 - y0 / (h * 0.45))})`;
    ctx.beginPath();
    const x0 = rng.next() * w;
    const span = w * rng.range(0.1, 0.35);
    for (let x = x0; x < x0 + span; x += 6 * s) {
      const y = y0 + Math.sin(x * f + ph) * amp;
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Distant reef silhouettes
  for (let l = 0; l < 2; l++) {
    const pts = ridge(rng, 128, 0.62);
    const base = h * (0.58 + l * 0.07);
    const col = l === 0 ? '#2a7fae' : '#1f6a98';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < pts.length; i++) ctx.lineTo((i / (pts.length - 1)) * w, base + pts[i] * h * 0.05);
    ctx.lineTo(w, h);
    ctx.fill();
    for (let i = 0; i < 160; i++) {
      const x = rng.next() * w;
      const idx = Math.round((x / w) * (pts.length - 1));
      const y = base + pts[idx] * h * 0.05 + rng.range(-0.01, 0.06) * h;
      ctx.fillStyle = mixHex(col, rng.pick(CORAL_COLORS), 0.18 + l * 0.1);
      ctx.beginPath();
      ctx.ellipse(x, y, s * rng.range(4, 14), s * rng.range(4, 10), 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  }

  // Distant fish schools
  for (let k = 0; k < 7; k++) {
    const cx = rng.next() * w;
    const cy = h * rng.range(0.1, 0.55);
    const dir = rng.sign();
    ctx.fillStyle = `rgba(10,50,100,${rng.range(0.35, 0.6)})`;
    const n = rng.int(25, 60);
    const rx = w * rng.range(0.05, 0.12);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next());
      const x = cx + Math.cos(a) * d * rx;
      const y = cy + Math.sin(a) * d * rx * 0.4;
      const l = s * rng.range(5, 9);
      ctx.beginPath();
      ctx.ellipse(x, y, l, l * 0.35, 0, 0, Math.PI * 2);
      ctx.moveTo(x - dir * l, y);
      ctx.lineTo(x - dir * l * 1.6, y - l * 0.4);
      ctx.lineTo(x - dir * l * 1.6, y + l * 0.4);
      ctx.fill();
    }
  }

  // Sand floor
  const sandTop = h * 0.78;
  const sp = ridge(rng, 64, 0.5);
  ctx.fillStyle = vGradient(ctx, sandTop - h * 0.03, h, [
    [0, '#9fb7a8'],
    [0.3, '#d8c49a'],
    [1, '#b39364'],
  ]);
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i < sp.length; i++) ctx.lineTo((i / (sp.length - 1)) * w, sandTop + sp[i] * h * 0.025);
  ctx.lineTo(w, h);
  ctx.fill();
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rng.pick(['rgba(255,250,230,0.5)', 'rgba(120,90,60,0.35)', 'rgba(255,255,255,0.4)']);
    const r = s * rng.range(0.8, 2.2);
    ctx.fillRect(rng.next() * w, sandTop + rng.next() * (h - sandTop), r, r);
  }

  // Corals, sorted far → near
  type Coral = { x: number; y: number; size: number; kind: number };
  const corals: Coral[] = [];
  for (let i = 0; i < 70; i++) {
    const y = h * rng.range(0.62, 1.02);
    const depth = (y - h * 0.62) / (h * 0.4);
    corals.push({ x: rng.next() * w, y, size: h * (0.05 + depth * 0.12) * rng.range(0.7, 1.3), kind: rng.int(0, 5) });
  }
  corals.sort((p, q) => p.y - q.y);
  ctx.lineCap = 'round';
  for (const c of corals) {
    const col = rng.pick(CORAL_COLORS);
    const { x, y, size } = c;
    if (c.kind === 0) {
      // Branching coral
      ctx.strokeStyle = mixHex(col, '#40204a', 0.25);
      for (let k = 0; k < 3; k++) coralBranch(ctx, x + rng.range(-0.2, 0.2) * size, y, size * 0.3, -Math.PI / 2 + rng.range(-0.5, 0.5), size * 0.07, 4, 0.55, rng);
      ctx.fillStyle = mixHex(col, '#ffffff', 0.4);
      for (let k = 0; k < 18; k++) {
        ctx.beginPath();
        ctx.arc(x + rng.range(-0.6, 0.6) * size, y - rng.range(0.4, 1) * size, size * 0.025, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (c.kind === 1) {
      // Brain coral
      const r = size * 0.55;
      const dome = new Path2D();
      dome.ellipse(x, y, r, r * 0.75, 0, Math.PI, Math.PI * 2);
      dome.closePath();
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.6, r * 0.1, x, y, r * 1.1);
      g.addColorStop(0, mixHex(col, '#ffffff', 0.35));
      g.addColorStop(1, mixHex(col, '#2a1030', 0.4));
      ctx.fillStyle = g;
      ctx.fill(dome);
      ctx.save();
      ctx.clip(dome);
      ctx.strokeStyle = mixHex(col, '#2a1030', 0.55);
      ctx.lineWidth = Math.max(1, r * 0.035);
      const f = rng.range(10, 18) / r;
      for (let yy = y - r * 0.75; yy < y; yy += r * 0.09) {
        const ph = rng.range(0, 6);
        ctx.beginPath();
        for (let xx = x - r; xx <= x + r; xx += r * 0.04) {
          const py = yy + Math.sin(xx * f + ph) * r * 0.04;
          if (xx === x - r) ctx.moveTo(xx, py);
          else ctx.lineTo(xx, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (c.kind === 2) {
      // Sea fan
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.85;
      for (let k = 0; k < 3; k++) coralBranch(ctx, x, y, size * 0.28, -Math.PI / 2 + (k - 1) * 0.45, size * 0.03, 5, 0.45, rng);
      ctx.globalAlpha = 1;
    } else if (c.kind === 3) {
      // Tube sponges
      const n = rng.int(3, 6);
      for (let k = 0; k < n; k++) {
        const tx = x + (k - n / 2) * size * 0.18 + rng.range(-0.05, 0.05) * size;
        const tw = size * rng.range(0.1, 0.16);
        const th = size * rng.range(0.4, 1);
        const tcol = k % 2 ? col : mixHex(col, '#ffcc66', 0.3);
        const g = ctx.createLinearGradient(tx - tw / 2, 0, tx + tw / 2, 0);
        g.addColorStop(0, mixHex(tcol, '#ffffff', 0.3));
        g.addColorStop(1, mixHex(tcol, '#1a0a20', 0.45));
        ctx.fillStyle = g;
        ctx.fillRect(tx - tw / 2, y - th, tw, th);
        ctx.fillStyle = mixHex(tcol, '#ffffff', 0.2);
        ctx.beginPath();
        ctx.ellipse(tx, y - th, tw / 2, tw * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = mixHex(tcol, '#140814', 0.7);
        ctx.beginPath();
        ctx.ellipse(tx, y - th, tw * 0.34, tw * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (c.kind === 4) {
      // Anemone
      const r = size * 0.45;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, r * 0.08);
      const n = 36;
      for (let k = 0; k < n; k++) {
        const a = -Math.PI + (Math.PI * (k + 0.5)) / n;
        const ex = x + Math.cos(a) * r * rng.range(0.8, 1.1);
        const ey = y - r * 0.2 + Math.sin(a) * r * rng.range(0.8, 1.2);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r * 0.25, y - r * 0.15);
        ctx.quadraticCurveTo(x + Math.cos(a) * r * 0.6 + rng.range(-0.15, 0.15) * r, y - r * 0.5, ex, ey);
        ctx.stroke();
        ctx.fillStyle = mixHex(col, '#ffffff', 0.5);
        ctx.beginPath();
        ctx.arc(ex, ey, r * 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = mixHex(col, '#3a1030', 0.4);
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.05, r * 0.35, r * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      // A clownfish living in it
      if (rng.next() < 0.6) fish(ctx, x + rng.range(-0.3, 0.3) * r, y - r * 1.1, r * 0.7, rng.sign(), 0, rng);
    } else {
      // Seaweed
      const n = rng.int(3, 6);
      ctx.strokeStyle = rng.pick(['#2e9e4f', '#5cbf3a', '#1f7a5a', '#8fbf3a']);
      for (let k = 0; k < n; k++) {
        let px = x + rng.range(-0.2, 0.2) * size;
        let py = y;
        const seg = 12;
        const ph = rng.range(0, 6);
        for (let j = 0; j < seg; j++) {
          ctx.lineWidth = size * 0.06 * (1 - j / seg) + 1;
          const nx = x + (px - x) + Math.sin(j * 0.8 + ph) * size * 0.06;
          const ny = py - (size * 1.4) / seg;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(nx, ny);
          ctx.stroke();
          px = nx;
          py = ny;
        }
      }
    }
  }

  // Starfish and shells
  for (let i = 0; i < 14; i++) {
    const x = rng.next() * w;
    const y = h * rng.range(0.86, 0.99);
    const r = s * rng.range(8, 16);
    ctx.fillStyle = rng.pick(['#ff6b3d', '#ffb347', '#e84a8a', '#f5e6c8']);
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (Math.PI * 2 * k) / 10 - Math.PI / 2;
      const rr = k % 2 ? r * 0.4 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.6);
    }
    ctx.fill();
  }

  // Jellyfish
  for (let i = 0; i < 4; i++) {
    const x = rng.next() * w;
    const y = h * rng.range(0.08, 0.4);
    const r = w * rng.range(0.015, 0.03);
    const col = rng.pick(['255,150,210', '200,160,255', '255,200,150']);
    ctx.strokeStyle = `rgba(${col},0.45)`;
    ctx.lineWidth = Math.max(1, r * 0.06);
    for (let k = 0; k < 7; k++) {
      const tx = x - r * 0.8 + (r * 1.6 * k) / 6;
      ctx.beginPath();
      ctx.moveTo(tx, y);
      ctx.bezierCurveTo(tx + r * 0.3, y + r, tx - r * 0.3, y + r * 2, tx + r * 0.1, y + r * rng.range(2.5, 3.5));
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, `rgba(${col},0.85)`);
    g.addColorStop(1, `rgba(${col},0.35)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.75, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Colourful fish: some schools, many solo
  for (let k = 0; k < 4; k++) {
    const cx = rng.next() * w;
    const cy = h * rng.range(0.15, 0.6);
    const kind = rng.int(1, 4);
    const dir = rng.sign();
    const len = w * rng.range(0.018, 0.03);
    const n = rng.int(8, 16);
    for (let i = 0; i < n; i++) {
      fish(ctx, cx + rng.range(-1, 1) * len * 5, cy + rng.range(-1, 1) * len * 2.2, len * rng.range(0.85, 1.15), dir, kind, rng);
    }
  }
  for (let i = 0; i < 45; i++) {
    const y = h * rng.range(0.05, 0.85);
    fish(ctx, rng.next() * w, y, w * rng.range(0.02, 0.06), rng.sign(), rng.int(0, 4), rng);
  }

  // Bubbles and drifting particles
  ctx.lineWidth = Math.max(1, s);
  for (let i = 0; i < 160; i++) {
    const r = s * rng.range(2, 8);
    const x = rng.next() * w;
    const y = rng.next() * h * 0.9;
    ctx.strokeStyle = 'rgba(230,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = `rgba(230,250,255,${rng.range(0.15, 0.5)})`;
    const r = s * rng.range(0.8, 2);
    ctx.fillRect(rng.next() * w, rng.next() * h, r, r);
  }
  ctx.lineCap = 'butt';
}

// ---------------------------------------------------------------- Gece Şehri

const CITY_NEON = ['#ff3d81', '#3df2ff', '#ffd23d', '#7cff6b', '#b46bff', '#ff8a3d'];

function paintNightCity(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const s = w / 1600;
  const horizon = h * 0.66;
  ctx.fillStyle = vGradient(ctx, 0, horizon, [
    [0, '#050817'],
    [0.45, '#141a48'],
    [0.8, '#3d2a6e'],
    [1, '#b04c7c'],
  ]);
  ctx.fillRect(0, 0, w, h);
  stars(ctx, w, h, rng, 450, horizon * 0.55);

  // Moon
  const mx = w * rng.range(0.1, 0.9);
  const my = h * rng.range(0.08, 0.18);
  const mr = w * 0.03;
  glow(ctx, mx, my, mr * 4, 'rgba(210,220,255,0.45)');
  ctx.fillStyle = '#f1f0e6';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(150,150,170,0.35)';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(mx + rng.range(-0.6, 0.6) * mr, my + rng.range(-0.6, 0.6) * mr, mr * rng.range(0.08, 0.22), 0, Math.PI * 2);
    ctx.fill();
  }

  // Clouds lit from below by the city
  for (let i = 0; i < 14; i++) {
    const cx = rng.next() * w;
    const cy = h * rng.range(0.06, 0.4);
    const lit = cy / (h * 0.4);
    for (let j = 0; j < 7; j++) {
      ctx.fillStyle = `rgba(${Math.round(80 + lit * 120)},${Math.round(60 + lit * 40)},${Math.round(130 + lit * 30)},${rng.range(0.12, 0.25)})`;
      ctx.beginPath();
      ctx.ellipse(cx + rng.range(-1, 1) * w * 0.06, cy + rng.range(-1, 1) * h * 0.012, w * rng.range(0.03, 0.08), h * rng.range(0.008, 0.02), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Search lights
  for (let i = 0; i < 3; i++) {
    const bx = w * rng.range(0.1, 0.9);
    const ang = -Math.PI / 2 + rng.range(-0.6, 0.6);
    const len = h * 0.8;
    const spread = 0.035;
    const g = ctx.createLinearGradient(bx, horizon, bx + Math.cos(ang) * len, horizon + Math.sin(ang) * len);
    g.addColorStop(0, 'rgba(200,220,255,0.22)');
    g.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx, horizon - h * 0.2);
    ctx.lineTo(bx + Math.cos(ang - spread) * len, horizon + Math.sin(ang - spread) * len);
    ctx.lineTo(bx + Math.cos(ang + spread) * len, horizon + Math.sin(ang + spread) * len);
    ctx.fill();
  }
  // Fireworks
  for (let k = 0; k < 3; k++) {
    const fx = w * rng.range(0.08, 0.92);
    const fy = h * rng.range(0.08, 0.3);
    const fr = w * rng.range(0.035, 0.065);
    const col = rng.pick(CITY_NEON);
    const col2 = rng.pick(CITY_NEON);
    glow(ctx, fx, fy, fr * 1.4, 'rgba(255,220,200,0.25)');
    const rays = rng.int(40, 70);
    ctx.lineWidth = Math.max(1, s * 1.4);
    for (let i = 0; i < rays; i++) {
      const a = (Math.PI * 2 * i) / rays + rng.range(-0.04, 0.04);
      const rr = fr * rng.range(0.75, 1.05);
      ctx.strokeStyle = i % 2 ? col : col2;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(fx + Math.cos(a) * rr * 0.25, fy + Math.sin(a) * rr * 0.25);
      ctx.lineTo(fx + Math.cos(a) * rr, fy + Math.sin(a) * rr + rr * 0.08);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * rr, fy + Math.sin(a) * rr + rr * 0.08, s * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Skyline layers, far → near
  const layers = [
    { base: '#2b2c62', min: 0.14, max: 0.32, wMin: 0.022, wMax: 0.045, win: 0.0024, lit: 0.35, signs: false },
    { base: '#1d1d4a', min: 0.12, max: 0.46, wMin: 0.03, wMax: 0.06, win: 0.003, lit: 0.4, signs: false },
    { base: '#131332', min: 0.1, max: 0.56, wMin: 0.035, wMax: 0.075, win: 0.0038, lit: 0.45, signs: true },
    { base: '#0a0a1e', min: 0.06, max: 0.22, wMin: 0.04, wMax: 0.09, win: 0.0048, lit: 0.5, signs: true },
  ];
  const signWords = ['OTEL', 'KAFE', 'SİNEMA', 'BAR', '24', 'PİZZA', 'ÇAY', 'MÜZE', 'ARENA', 'LOKANTA'];
  layers.forEach((L, li) => {
    let x = -rng.range(0, w * 0.03);
    while (x < w) {
      const bw = rng.range(L.wMin, L.wMax) * w;
      const bh = rng.range(L.min, L.max) * h;
      const top = horizon - bh;
      const base = mixHex(L.base, rng.pick(['#3a2a6a', '#1a3050', '#402040', '#203a3a']), 0.25);
      const style = rng.int(0, 4);
      // Body with a shaded side
      ctx.fillStyle = vGradient(ctx, top, horizon, [
        [0, mixHex(base, '#8a7ab8', 0.12)],
        [1, base],
      ]);
      ctx.fillRect(x, top, bw, bh);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + bw * 0.72, top, bw * 0.28, bh);
      // Roofs
      ctx.fillStyle = base;
      let tipY = top;
      if (style === 1) {
        ctx.beginPath();
        ctx.moveTo(x + bw * 0.15, top);
        ctx.lineTo(x + bw / 2, top - bh * 0.18);
        ctx.lineTo(x + bw * 0.85, top);
        ctx.fill();
        tipY = top - bh * 0.18;
        ctx.fillRect(x + bw * 0.49, tipY - bh * 0.08, Math.max(1, bw * 0.02), bh * 0.08);
        tipY -= bh * 0.08;
      } else if (style === 2) {
        ctx.fillRect(x + bw * 0.15, top - bh * 0.06, bw * 0.7, bh * 0.06);
        ctx.fillRect(x + bw * 0.3, top - bh * 0.11, bw * 0.4, bh * 0.05);
        tipY = top - bh * 0.11;
      } else if (style === 3) {
        ctx.beginPath();
        ctx.ellipse(x + bw / 2, top, bw * 0.35, bw * 0.25, 0, Math.PI, Math.PI * 2);
        ctx.fill();
        tipY = top - bw * 0.25;
      } else if (rng.next() < 0.5) {
        ctx.fillRect(x + bw * rng.range(0.1, 0.6), top - h * 0.012, bw * 0.2, h * 0.012);
      }
      if (rng.next() < 0.5) glow(ctx, x + bw / 2, tipY, w * 0.008, 'rgba(255,40,40,0.9)');

      // Windows
      const glass = style === 4;
      const win = L.win * w * rng.range(0.85, 1.2);
      const tint = rng.pick(['#ffd58a', '#ffe9b8', '#bfe6ff', '#fff4d6', '#ffc06a', '#c8ffe0']);
      const lit = L.lit * rng.range(0.6, 1.4);
      if (glass) {
        const gg = ctx.createLinearGradient(x, 0, x + bw, 0);
        gg.addColorStop(0, 'rgba(90,140,220,0.35)');
        gg.addColorStop(0.5, 'rgba(160,110,220,0.2)');
        gg.addColorStop(1, 'rgba(20,30,80,0.3)');
        ctx.fillStyle = gg;
        ctx.fillRect(x, top, bw, bh);
      }
      for (let wy = top + win * 1.5; wy < horizon - win * 2; wy += win * 2.3) {
        const rowLit = rng.next() < 0.12 ? 0.95 : rng.next() < 0.1 ? 0 : lit;
        if (glass) {
          ctx.fillStyle = `rgba(160,200,255,${rowLit > 0.9 ? 0.5 : 0.12})`;
          ctx.fillRect(x + 1, wy, bw - 2, Math.max(1, win * 0.25));
          continue;
        }
        for (let wx = x + win; wx < x + bw - win * 1.2; wx += win * 1.9) {
          if (rng.next() < rowLit) {
            ctx.fillStyle = tint;
            ctx.globalAlpha = rng.range(0.45, 1);
            ctx.fillRect(wx, wy, win, win * 1.25);
          } else if (li > 1) {
            ctx.fillStyle = 'rgba(120,130,200,0.12)';
            ctx.globalAlpha = 1;
            ctx.fillRect(wx, wy, win, win * 1.25);
          }
        }
        ctx.globalAlpha = 1;
      }
      // Neon edges
      if (li >= 2 && rng.next() < 0.3) {
        const nc = rng.pick(CITY_NEON);
        const ex = rng.next() < 0.5 ? x + 1 : x + bw - 1;
        ctx.strokeStyle = nc;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = s * 6;
        ctx.beginPath();
        ctx.moveTo(ex, top);
        ctx.lineTo(ex, horizon);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = s * 1.5;
        ctx.stroke();
      }
      // Neon signs
      if (L.signs && rng.next() < 0.45 && bh > h * 0.06) {
        const word = rng.pick(signWords);
        const fs = Math.max(8, Math.min(bw * 0.8 / (word.length * 0.65), h * 0.03));
        const nc = rng.pick(CITY_NEON);
        const sy = top + rng.range(0.15, 0.6) * bh;
        const sx = x + bw / 2;
        const boxW = Math.min(bw * 0.92, word.length * fs * 0.7 + fs * 0.6);
        ctx.fillStyle = '#120818';
        ctx.fillRect(sx - boxW / 2, sy - fs * 0.85, boxW, fs * 1.3);
        ctx.strokeStyle = nc;
        ctx.lineWidth = Math.max(1, s * 1.5);
        ctx.strokeRect(sx - boxW / 2, sy - fs * 0.85, boxW, fs * 1.3);
        ctx.save();
        ctx.font = `bold ${Math.round(fs)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = nc;
        ctx.shadowBlur = 10 * s;
        ctx.fillStyle = mixHex(nc, '#ffffff', 0.45);
        ctx.fillText(word, sx, sy + fs * 0.1, boxW * 0.9);
        ctx.restore();
        glow(ctx, sx, sy - fs * 0.2, boxW * 0.8, nc === '#ffd23d' ? 'rgba(255,210,60,0.3)' : 'rgba(255,90,200,0.25)');
      }
      x += bw + rng.range(0, 0.008) * w;
    }
    if (li < layers.length - 1) {
      ctx.fillStyle = vGradient(ctx, horizon - h * 0.35, horizon, [
        [0, 'rgba(120,60,140,0)'],
        [1, 'rgba(150,70,140,0.22)'],
      ]);
      ctx.fillRect(0, horizon - h * 0.35, w, h * 0.35);
    }
  });

  // Suspension bridge in front
  const left = rng.next() < 0.5;
  const bx0 = left ? -w * 0.05 : w * 0.5;
  const bx1 = left ? w * 0.5 : w * 1.05;
  const deck = horizon - h * 0.02;
  const t1 = bx0 + (bx1 - bx0) * 0.25;
  const t2 = bx0 + (bx1 - bx0) * 0.75;
  const towerTop = horizon - h * 0.2;
  ctx.fillStyle = '#0c0c22';
  ctx.fillRect(bx0, deck, bx1 - bx0, h * 0.012);
  for (const tx of [t1, t2]) {
    ctx.fillRect(tx - w * 0.006, towerTop, w * 0.003, horizon - towerTop);
    ctx.fillRect(tx + w * 0.003, towerTop, w * 0.003, horizon - towerTop);
    ctx.fillRect(tx - w * 0.006, towerTop + h * 0.03, w * 0.012, h * 0.006);
    glow(ctx, tx, towerTop, w * 0.007, 'rgba(255,40,40,0.9)');
  }
  const cable = (xa: number, ya: number, xb: number, yb: number, sag: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push([xa + (xb - xa) * t, ya + (yb - ya) * t + Math.sin(t * Math.PI) * sag]);
    }
    return pts;
  };
  const cables = [cable(bx0, deck, t1, towerTop, h * 0.05), cable(t1, towerTop, t2, towerTop, deck - towerTop - h * 0.01), cable(t2, towerTop, bx1, deck, h * 0.05)];
  ctx.strokeStyle = '#2a2a55';
  ctx.lineWidth = Math.max(1, s * 2);
  for (const c of cables) {
    ctx.beginPath();
    c.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
    ctx.lineWidth = Math.max(1, s * 0.8);
    for (let i = 1; i < c.length - 1; i += 2) {
      ctx.beginPath();
      ctx.moveTo(c[i][0], c[i][1]);
      ctx.lineTo(c[i][0], deck);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(1, s * 2);
    ctx.fillStyle = '#fff0b0';
    for (let i = 0; i < c.length; i += 2) ctx.fillRect(c[i][0] - s, c[i][1] - s, s * 2.2, s * 2.2);
  }
  for (let x = bx0; x < bx1; x += w * 0.008) {
    ctx.fillStyle = rng.next() < 0.5 ? '#ffd58a' : '#ff5a5a';
    ctx.fillRect(x, deck + h * 0.004, s * 2.5, s * 1.6);
  }

  // Promenade with street lamps
  ctx.fillStyle = '#07071a';
  ctx.fillRect(0, horizon - h * 0.008, w, h * 0.01);
  for (let x = rng.range(0, w * 0.03); x < w; x += w * 0.03) {
    ctx.fillStyle = '#07071a';
    ctx.fillRect(x, horizon - h * 0.03, s * 2, h * 0.025);
    glow(ctx, x + s, horizon - h * 0.03, w * 0.008, 'rgba(255,200,120,0.9)');
  }

  // Water: wavy reflection of everything above
  const waterH = h - horizon;
  ctx.fillStyle = '#060614';
  ctx.fillRect(0, horizon, w, waterH);
  // Copy the mirrored band once; drawing a canvas onto itself per strip is very slow.
  const band = Math.min(Math.ceil(waterH), Math.floor(horizon));
  const mirror = document.createElement('canvas');
  mirror.width = w;
  mirror.height = band;
  const mctx = mirror.getContext('2d')!;
  mctx.translate(0, band);
  mctx.scale(1, -1);
  mctx.drawImage(ctx.canvas, 0, horizon - band, w, band, 0, 0, w, band);
  const strip = Math.max(2, Math.round(3 * s));
  const ph = rng.range(0, 6);
  ctx.globalAlpha = 0.85;
  for (let y = 0; y < band; y += strip) {
    const sh = Math.min(strip, band - y);
    const dx = Math.sin(y * 0.09 / s + ph) * s * (2 + (y / waterH) * 10);
    ctx.drawImage(mirror, 0, y, w, sh, dx, horizon + y, w, sh);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = vGradient(ctx, horizon, h, [
    [0, 'rgba(10,8,35,0.2)'],
    [1, 'rgba(5,4,20,0.5)'],
  ]);
  ctx.fillRect(0, horizon, w, waterH);
  for (let i = 0; i < 1500; i++) {
    const y = horizon + rng.next() * waterH;
    ctx.fillStyle = rng.pick([...CITY_NEON, '#ffd58a', '#ffffff']);
    ctx.globalAlpha = rng.range(0.15, 0.5);
    ctx.fillRect(rng.next() * w, y, s * rng.range(6, 40), Math.max(1, s * 1.4));
  }
  ctx.globalAlpha = 1;

  // Boats
  for (let i = 0; i < 4; i++) {
    const x = rng.next() * w;
    const y = horizon + waterH * rng.range(0.25, 0.85);
    const bl = w * rng.range(0.03, 0.06) * (0.6 + (y - horizon) / waterH);
    ctx.fillStyle = '#0b0b1c';
    ctx.beginPath();
    ctx.moveTo(x - bl / 2, y);
    ctx.lineTo(x + bl / 2, y);
    ctx.lineTo(x + bl * 0.4, y + bl * 0.15);
    ctx.lineTo(x - bl * 0.4, y + bl * 0.15);
    ctx.fill();
    ctx.fillRect(x - bl * 0.2, y - bl * 0.15, bl * 0.35, bl * 0.15);
    ctx.fillStyle = '#ffd58a';
    for (let k = 0; k < 3; k++) ctx.fillRect(x - bl * 0.16 + k * bl * 0.1, y - bl * 0.11, bl * 0.05, bl * 0.05);
    glow(ctx, x, y - bl * 0.1, bl * 0.6, 'rgba(255,200,120,0.4)');
    ctx.fillStyle = 'rgba(255,210,140,0.35)';
    for (let k = 0; k < 6; k++) ctx.fillRect(x - bl * 0.3 + rng.range(-0.2, 0.2) * bl, y + bl * (0.25 + k * 0.12), bl * rng.range(0.2, 0.5), Math.max(1, s * 1.4));
  }
}

// ---------------------------------------------------------------- Sonbahar Ormanı

const AUTUMN_LEAVES = ['#d7261e', '#e85d04', '#f48c06', '#faa307', '#ffba08', '#9d0208', '#c75b12', '#b5651d', '#e9c46a', '#a3b18a', '#6a994e', '#8c2f39'];

function paintAutumn(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const s = w / 1600;
  const horizon = h * 0.55;
  const vx = w * rng.range(0.4, 0.6);
  const hazeCol = '#f1d3a6';

  ctx.fillStyle = vGradient(ctx, 0, horizon, [
    [0, '#7fb0d8'],
    [0.6, '#cfd8c8'],
    [1, '#f8d9a0'],
  ]);
  ctx.fillRect(0, 0, w, h);
  glow(ctx, vx + w * rng.range(-0.1, 0.1), horizon - h * 0.12, w * 0.35, 'rgba(255,220,150,0.6)');

  // Distant hazy treeline
  for (let l = 0; l < 3; l++) {
    const t = l / 2;
    const baseY = horizon + h * 0.01 * l;
    for (let i = 0; i < 260; i++) {
      const x = rng.next() * w;
      const r = h * rng.range(0.015, 0.04) * (1 + t * 0.6);
      ctx.fillStyle = mixHex(rng.pick(AUTUMN_LEAVES), hazeCol, 0.65 - t * 0.25);
      ctx.beginPath();
      ctx.arc(x, baseY - r * 0.5 - rng.next() * h * (0.07 + t * 0.06), r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ground
  ctx.fillStyle = vGradient(ctx, horizon, h, [
    [0, '#a98455'],
    [0.4, '#7a5530'],
    [1, '#4b2e17'],
  ]);
  ctx.fillRect(0, horizon, w, h - horizon);

  // Winding path
  const pph = rng.range(0, Math.PI * 2);
  const pathAt = (v: number) => ({
    cx: vx + Math.sin(v * Math.PI * 1.3 + pph) * w * 0.12 * v - Math.sin(pph) * w * 0.12 * v,
    hw: w * (0.006 + 0.32 * v ** 1.3),
  });
  const pathPoly = (inset: number) => {
    ctx.beginPath();
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const v = i / steps;
      const p = pathAt(v);
      ctx.lineTo(p.cx - p.hw * inset, horizon + v * (h - horizon));
    }
    for (let i = steps; i >= 0; i--) {
      const v = i / steps;
      const p = pathAt(v);
      ctx.lineTo(p.cx + p.hw * inset, horizon + v * (h - horizon));
    }
    ctx.closePath();
  };
  ctx.fillStyle = vGradient(ctx, horizon, h, [
    [0, '#e2c08c'],
    [1, '#a9794a'],
  ]);
  pathPoly(1);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,235,190,0.25)';
  pathPoly(0.45);
  ctx.fill();

  // Grass texture
  ctx.lineWidth = Math.max(1, s);
  for (let i = 0; i < 1800; i++) {
    const v = rng.next();
    const y = horizon + v * (h - horizon);
    const p = pathAt(v);
    let x = rng.next() * w;
    if (Math.abs(x - p.cx) < p.hw) x = p.cx + Math.sign(x - p.cx || 1) * (p.hw + rng.next() * w * 0.05);
    const gl = s * (2 + v * 14);
    ctx.strokeStyle = rng.pick(['#7a8a3a', '#9a8a3a', '#5f6e2e', '#b09048', '#8a5a2a']);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-0.4, 0.4) * gl, y - gl);
    ctx.stroke();
  }

  // Fence along one side
  const fenceSide = rng.sign();
  const posts: [number, number, number][] = [];
  for (let v = 0.06; v < 1.05; v *= 1.22) {
    const p = pathAt(Math.min(v, 1));
    const y = horizon + v * (h - horizon);
    posts.push([p.cx + fenceSide * (p.hw + w * 0.02 * v), y, h * 0.09 * v]);
  }
  ctx.fillStyle = '#5a3a22';
  ctx.strokeStyle = '#6b4628';
  for (let i = 0; i < posts.length; i++) {
    const [x, y, ph] = posts[i];
    ctx.fillRect(x - ph * 0.06, y - ph, ph * 0.12, ph);
    if (i > 0) {
      const [px, py, pph2] = posts[i - 1];
      ctx.lineWidth = Math.max(1, ph * 0.06);
      ctx.beginPath();
      ctx.moveTo(px, py - pph2 * 0.8);
      ctx.lineTo(x, y - ph * 0.8);
      ctx.moveTo(px, py - pph2 * 0.45);
      ctx.lineTo(x, y - ph * 0.45);
      ctx.stroke();
    }
  }

  // Trees, far → near
  type Tree = { x: number; v: number };
  const trees: Tree[] = [];
  for (let i = 0; i < 46; i++) {
    const v = 0.02 + rng.next() ** 1.5 * 0.95;
    const p = pathAt(v);
    let x = rng.next() * w;
    const margin = p.hw + w * (0.01 + v * 0.05);
    if (Math.abs(x - p.cx) < margin) x = p.cx + Math.sign(x - p.cx || 1) * (margin + rng.next() * w * 0.1);
    trees.push({ x, v });
  }
  trees.sort((a, b) => a.v - b.v);
  for (const t of trees) {
    const baseY = horizon + t.v * (h - horizon);
    const hz = Math.max(0, 0.55 - t.v * 0.9);
    const th = h * (0.2 + t.v * 1.1);
    const tw = w * (0.004 + t.v * 0.03);
    const topY = baseY - th;
    // Trunk
    const trunkCol = mixHex(rng.pick(['#4a3020', '#5b4636', '#3b2a20', '#6a6058']), hazeCol, hz);
    const tg = ctx.createLinearGradient(t.x - tw / 2, 0, t.x + tw / 2, 0);
    tg.addColorStop(0, mixHex(trunkCol, '#c8a070', 0.25));
    tg.addColorStop(1, mixHex(trunkCol, '#120a05', 0.4));
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(t.x - tw * 0.65, baseY);
    ctx.lineTo(t.x - tw * 0.35, topY + th * 0.3);
    ctx.lineTo(t.x + tw * 0.35, topY + th * 0.3);
    ctx.lineTo(t.x + tw * 0.65, baseY);
    ctx.fill();
    if (tw > 12) {
      ctx.strokeStyle = 'rgba(20,10,5,0.35)';
      ctx.lineWidth = Math.max(1, tw * 0.04);
      for (let k = 0; k < 6; k++) {
        const bx = t.x + rng.range(-0.4, 0.4) * tw;
        const by = topY + th * rng.range(0.35, 0.8);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + rng.range(-0.1, 0.1) * tw, by + th * 0.1, bx, by + th * rng.range(0.1, 0.25));
        ctx.stroke();
      }
    }
    // Branches
    ctx.strokeStyle = trunkCol;
    ctx.lineCap = 'round';
    const cr = th * 0.36;
    const cy = topY + cr * 0.75;
    for (let k = 0; k < 5; k++) {
      const by = topY + th * rng.range(0.3, 0.5);
      const side = k % 2 ? 1 : -1;
      ctx.lineWidth = tw * 0.3;
      ctx.beginPath();
      ctx.moveTo(t.x, by);
      ctx.quadraticCurveTo(t.x + side * cr * 0.3, by - cr * 0.2, t.x + side * cr * rng.range(0.4, 0.8), by - cr * rng.range(0.3, 0.7));
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // Canopy: a dark under-layer, then many individual leaves
    const main = [rng.pick(AUTUMN_LEAVES), rng.pick(AUTUMN_LEAVES), rng.pick(AUTUMN_LEAVES)];
    const shades = main.flatMap((c) => [mixHex(c, '#2a0e05', 0.25), c, mixHex(c, '#fff0b0', 0.25)]).map((c) => mixHex(c, hazeCol, hz));
    for (let k = 0; k < 9; k++) {
      ctx.fillStyle = mixHex(mixHex(main[k % 3], '#2a0e05', 0.4), hazeCol, hz);
      ctx.beginPath();
      ctx.arc(t.x + rng.range(-0.45, 0.45) * cr, cy + rng.range(-0.3, 0.3) * cr, cr * rng.range(0.25, 0.42), 0, Math.PI * 2);
      ctx.fill();
    }
    const ls = Math.max(1.5, Math.min(cr * 0.07, s * 16));
    const leaves = Math.min(2600, Math.round((140 + t.v * 300) * ((cr * 0.07) / ls) ** 2));
    for (let k = 0; k < leaves; k++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next());
      const lx = t.x + Math.cos(a) * d * cr * 1.05;
      const ly = cy + Math.sin(a) * d * cr * 0.85;
      const shadeIdx = ly < cy ? 2 : ly > cy + cr * 0.4 ? 0 : 1;
      ctx.fillStyle = shades[rng.int(0, 2) * 3 + (rng.next() < 0.6 ? shadeIdx : rng.int(0, 2))];
      ctx.beginPath();
      ctx.ellipse(lx, ly, ls * rng.range(0.7, 1.3), ls * 0.55, rng.range(0, Math.PI), 0, Math.PI * 2);
      ctx.fill();
    }
    // Mushrooms at the foot of close trees
    if (t.v > 0.45 && rng.next() < 0.5) {
      const count = rng.int(1, 3);
      for (let k = 0; k < count; k++) {
        const mx = t.x + rng.range(-1.5, 1.5) * tw;
        const msz = s * 10 * t.v * rng.range(0.7, 1.3);
        ctx.fillStyle = '#efe4cc';
        ctx.fillRect(mx - msz * 0.15, baseY - msz * 0.8, msz * 0.3, msz * 0.8);
        ctx.fillStyle = '#c62828';
        ctx.beginPath();
        ctx.ellipse(mx, baseY - msz * 0.8, msz * 0.6, msz * 0.45, 0, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        for (let d = 0; d < 4; d++) {
          ctx.beginPath();
          ctx.arc(mx + rng.range(-0.35, 0.35) * msz, baseY - msz * rng.range(0.9, 1.1), msz * 0.07, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Sun rays through the canopy
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const x0 = w * rng.range(-0.1, 0.9);
    const bw = w * rng.range(0.01, 0.04);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,220,150,0.12)');
    g.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + bw, 0);
    ctx.lineTo(x0 + bw * 2 + w * 0.15, h);
    ctx.lineTo(x0 + w * 0.15, h);
    ctx.fill();
  }
  ctx.restore();

  // Fallen leaves (fewer on the path)
  for (let i = 0; i < 3800; i++) {
    const v = rng.next();
    const y = horizon + v * (h - horizon) + h * 0.005;
    const x = rng.next() * w;
    const p = pathAt(v);
    if (Math.abs(x - p.cx) < p.hw && rng.next() < 0.6) continue;
    const ls = s * (1.2 + v * 9) * rng.range(0.7, 1.3);
    ctx.fillStyle = rng.pick(AUTUMN_LEAVES);
    ctx.beginPath();
    ctx.ellipse(x, y, ls, ls * 0.5, rng.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }

  // Leaves in the air
  for (let i = 0; i < 140; i++) {
    const x = rng.next() * w;
    const y = rng.next() * h;
    const ls = s * rng.range(4, 10);
    const a = rng.range(0, Math.PI);
    ctx.fillStyle = rng.pick(AUTUMN_LEAVES);
    ctx.beginPath();
    ctx.ellipse(x, y, ls, ls * 0.45, a, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,20,5,0.5)';
    ctx.lineWidth = Math.max(1, s * 0.8);
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * ls, y - Math.sin(a) * ls);
    ctx.lineTo(x + Math.cos(a) * ls, y + Math.sin(a) * ls);
    ctx.stroke();
  }
}

// ------------------------------------------------------------ desert night

function paintDesert(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const horizon = h * 0.58;
  ctx.fillStyle = vGradient(ctx, 0, horizon, [
    [0, '#0b1030'],
    [0.55, '#2b2466'],
    [0.85, '#7a3f78'],
    [1, '#e08a5c'],
  ]);
  ctx.fillRect(0, 0, w, h);

  // Stars and the milky band
  for (let i = 0; i < 700; i++) {
    const x = rng.next() * w;
    const y = rng.next() ** 1.6 * horizon * 0.95;
    const r = rng.range(0.4, 1.8) * (w / 1600);
    ctx.globalAlpha = rng.range(0.35, 1);
    ctx.fillStyle = rng.pick(['#ffffff', '#fde68a', '#bfdbfe', '#fbcfe8']);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const bandTilt = rng.range(-0.25, 0.25);
  for (let i = 0; i < 40; i++) {
    const t = i / 39;
    glow(ctx, w * t, horizon * (0.25 + bandTilt * (t - 0.5)) + rng.range(-1, 1) * h * 0.05, h * rng.range(0.08, 0.16), 'rgba(196,181,253,0.12)');
  }

  // Moon
  const mx = w * rng.range(0.15, 0.85);
  const my = horizon * rng.range(0.18, 0.4);
  const mr = h * 0.07;
  glow(ctx, mx, my, mr * 5, 'rgba(254,243,199,0.35)');
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,160,120,0.35)';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(mx + rng.range(-0.6, 0.6) * mr, my + rng.range(-0.6, 0.6) * mr, mr * rng.range(0.08, 0.2), 0, Math.PI * 2);
    ctx.fill();
  }

  // Dunes, far (cool) to near (warm)
  const layers = 6;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const base = horizon + (h - horizon) * (t ** 1.3) * 0.85;
    const amp = h * (0.03 + t * 0.08);
    const f1 = rng.range(1.2, 2.6) / w;
    const f2 = rng.range(3, 6) / w;
    const p1 = rng.range(0, 7);
    const p2 = rng.range(0, 7);
    const yAt = (x: number) => base - amp * (0.6 * Math.sin(x * f1 * Math.PI * 2 + p1) + 0.4 * Math.sin(x * f2 * Math.PI * 2 + p2));
    const lit = mixHex('#5b3a6e', '#f4a261', t);
    const shade = mixHex('#2a1f4a', '#9c4a2f', t);
    ctx.fillStyle = vGradient(ctx, base - amp, h, [
      [0, lit],
      [1, shade],
    ]);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 160) ctx.lineTo(x, yAt(x));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // Wind ripples on the near dunes
    if (t > 0.4) {
      ctx.strokeStyle = 'rgba(255,230,190,0.18)';
      ctx.lineWidth = Math.max(1, h * 0.002);
      for (let r = 0; r < 14 * t; r++) {
        const off = rng.range(0.02, 0.5) * (h - base + amp);
        ctx.beginPath();
        for (let x = 0; x <= w; x += w / 80) ctx.lineTo(x, yAt(x) + off + Math.sin(x * 0.02 + r) * h * 0.004);
        ctx.stroke();
      }
    }
    // A camel caravan on one ridge
    if (l === 2) {
      const cx0 = w * rng.range(0.15, 0.6);
      ctx.fillStyle = '#1c1433';
      for (let c = 0; c < 4; c++) {
        const cx = cx0 + c * w * 0.035;
        const cy = yAt(cx);
        const u = h * 0.012;
        ctx.beginPath();
        ctx.ellipse(cx, cy - u * 2.2, u * 1.6, u * 0.8, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - u * 0.3, cy - u * 2.9, u * 0.6, u * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx + u * 1.2, cy - u * 3.6, u * 0.35, u * 1.6);
        ctx.fillRect(cx + u * 1.2, cy - u * 3.8, u * 0.8, u * 0.4);
        for (const lx of [-1.1, -0.5, 0.5, 1.1]) ctx.fillRect(cx + lx * u, cy - u * 1.7, u * 0.22, u * 1.7);
      }
    }
  }
}

// ------------------------------------------------------------ lavender field

function paintLavender(ctx: Ctx, w: number, h: number, rng: Rng): void {
  const horizon = h * 0.42;
  ctx.fillStyle = vGradient(ctx, 0, horizon, [
    [0, '#7cc6f2'],
    [0.7, '#cde8f5'],
    [1, '#fde7c8'],
  ]);
  ctx.fillRect(0, 0, w, h);
  const sx = w * rng.range(0.2, 0.8);
  glow(ctx, sx, horizon - h * 0.08, w * 0.3, 'rgba(255,236,170,0.8)');
  ctx.fillStyle = '#fff6d6';
  ctx.beginPath();
  ctx.arc(sx, horizon - h * 0.08, h * 0.045, 0, Math.PI * 2);
  ctx.fill();

  // Clouds
  for (let c = 0; c < 6; c++) {
    const cx = rng.next() * w;
    const cy = horizon * rng.range(0.1, 0.55);
    const s = h * rng.range(0.03, 0.06);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(cx + (i - 2.5) * s * 0.9, cy + Math.sin(i * 1.7) * s * 0.3, s * rng.range(0.7, 1.2), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Rolling hills with cypress trees and a farmhouse
  for (let l = 0; l < 3; l++) {
    const base = horizon + h * 0.02 * l;
    const amp = h * (0.05 - l * 0.012);
    const p = rng.range(0, 7);
    ctx.fillStyle = ['#9bb7a0', '#7fa36f', '#6b8f4e'][l];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 100) ctx.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin((x / w) * Math.PI * (2 + l) + p)));
    ctx.lineTo(w, h);
    ctx.fill();
  }
  const hx = w * rng.range(0.1, 0.8);
  const hy = horizon + h * 0.03;
  const u = h * 0.03;
  ctx.fillStyle = '#f2e3c6';
  ctx.fillRect(hx, hy - u, u * 2.2, u);
  ctx.fillStyle = '#c2603d';
  ctx.beginPath();
  ctx.moveTo(hx - u * 0.2, hy - u);
  ctx.lineTo(hx + u * 1.1, hy - u * 1.7);
  ctx.lineTo(hx + u * 2.4, hy - u);
  ctx.fill();
  ctx.fillStyle = '#6b4a2b';
  ctx.fillRect(hx + u * 0.9, hy - u * 0.55, u * 0.4, u * 0.55);
  for (let i = 0; i < 9; i++) {
    const tx = rng.next() * w;
    const th = h * rng.range(0.05, 0.1);
    ctx.fillStyle = '#2f4f2a';
    ctx.beginPath();
    ctx.ellipse(tx, horizon + h * 0.03 - th / 2, th * 0.12, th / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lavender rows converging on a vanishing point
  const vx = w * rng.range(0.35, 0.65);
  const top = horizon + h * 0.07;
  ctx.fillStyle = vGradient(ctx, top, h, [
    [0, '#7c6aa8'],
    [1, '#4a3a6b'],
  ]);
  ctx.fillRect(0, top, w, h - top);
  const rows = 15;
  for (let r = -rows; r <= rows; r++) {
    const xBottom = vx + (r / rows) * w * 1.6;
    // Soil gap between rows
    ctx.strokeStyle = '#5e4630';
    ctx.lineWidth = Math.max(1, w * 0.004);
    ctx.beginPath();
    ctx.moveTo(vx + (r / rows) * w * 0.02, top);
    ctx.lineTo(xBottom + (w / rows) * 0.8, h);
    ctx.stroke();
    // Flower tufts along the row, bigger towards the viewer
    for (let k = 0; k < 70; k++) {
      const v = (k / 70) ** 1.8;
      const y = top + (h - top) * v;
      const xa = vx + (r / rows) * w * 0.02;
      const x = xa + (xBottom - xa) * v + rng.range(-1, 1) * w * 0.004 * (1 + v * 4);
      const size = h * (0.003 + v * 0.02);
      ctx.fillStyle = mixHex(rng.pick(['#9b7fd4', '#b393e6', '#8a63c9', '#c4a8f0']), '#e9e3f5', (1 - v) * 0.35);
      ctx.beginPath();
      ctx.ellipse(x, y, size * 0.6, size * 1.4, rng.range(-0.3, 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // A few bees / butterflies near the front
  for (let b = 0; b < 5; b++) {
    const bx = rng.next() * w;
    const by = h * rng.range(0.65, 0.92);
    const bs = h * 0.012;
    ctx.fillStyle = rng.pick(['#facc15', '#fb923c', '#f472b6']);
    ctx.beginPath();
    ctx.ellipse(bx - bs, by, bs, bs * 0.6, -0.5, 0, Math.PI * 2);
    ctx.ellipse(bx + bs, by, bs, bs * 0.6, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(bx - bs * 0.15, by - bs * 0.6, bs * 0.3, bs * 1.2);
  }
}

// ------------------------------------------------------------ galaxy

function paintGalaxy(ctx: Ctx, w: number, h: number, rng: Rng): void {
  ctx.fillStyle = '#05030f';
  ctx.fillRect(0, 0, w, h);
  // Nebula clouds
  const hues = ['rgba(236,72,153,0.16)', 'rgba(99,102,241,0.18)', 'rgba(34,211,238,0.13)', 'rgba(168,85,247,0.16)', 'rgba(251,146,60,0.1)'];
  for (let i = 0; i < 70; i++) {
    glow(ctx, rng.next() * w, rng.next() * h, h * rng.range(0.08, 0.3), rng.pick(hues));
  }
  // Spiral galaxy
  const gx = w * rng.range(0.3, 0.7);
  const gy = h * rng.range(0.35, 0.65);
  const arms = 3;
  const tilt = rng.range(0.45, 0.7);
  const rot = rng.range(0, Math.PI * 2);
  glow(ctx, gx, gy, h * 0.18, 'rgba(255,236,200,0.85)');
  for (let i = 0; i < 4200; i++) {
    const arm = i % arms;
    const t = rng.next() ** 0.7;
    const a = rot + arm * ((Math.PI * 2) / arms) + t * Math.PI * 3.2 + rng.range(-0.35, 0.35) * (1 - t * 0.5);
    const rr = t * h * 0.42;
    const x = gx + Math.cos(a) * rr;
    const y = gy + Math.sin(a) * rr * tilt;
    ctx.globalAlpha = rng.range(0.3, 1) * (1 - t * 0.5);
    ctx.fillStyle = t < 0.25 ? '#fde68a' : rng.pick(['#c4b5fd', '#93c5fd', '#f9a8d4', '#ffffff']);
    ctx.fillRect(x, y, rng.range(0.6, 2.2) * (w / 1600), rng.range(0.6, 2.2) * (w / 1600));
  }
  ctx.globalAlpha = 1;
  // Background stars
  for (let i = 0; i < 900; i++) {
    ctx.globalAlpha = rng.range(0.25, 1);
    ctx.fillStyle = '#ffffff';
    const r = rng.range(0.3, 1.6) * (w / 1600);
    ctx.beginPath();
    ctx.arc(rng.next() * w, rng.next() * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Planets in the foreground
  const planets = rng.int(2, 3);
  for (let p = 0; p < planets; p++) {
    const px = w * (p === 0 ? rng.range(0.05, 0.25) : rng.range(0.7, 0.95));
    const py = h * rng.range(0.15, 0.85);
    const pr = h * rng.range(0.06, 0.14);
    const [c1, c2] = rng.pick([
      ['#f59e0b', '#7c2d12'],
      ['#38bdf8', '#1e3a8a'],
      ['#f472b6', '#701a75'],
      ['#a3e635', '#14532d'],
    ]);
    const g = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
    // Bands
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.clip();
    for (let b = 0; b < 6; b++) {
      ctx.fillStyle = `rgba(255,255,255,${rng.range(0.04, 0.12)})`;
      ctx.fillRect(px - pr, py - pr + (b / 6) * pr * 2 + rng.range(0, pr * 0.1), pr * 2, pr * rng.range(0.06, 0.16));
    }
    ctx.restore();
    if (p === 0) {
      ctx.strokeStyle = 'rgba(253,230,138,0.7)';
      ctx.lineWidth = pr * 0.08;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.7, pr * 0.45, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
