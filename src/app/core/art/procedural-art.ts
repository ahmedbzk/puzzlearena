import { Rng, subSeed } from '../../games/jigsaw/core/rng';

/**
 * Procedurally painted puzzle pictures.
 *
 * They need no image licensing, are reproducible from a seed (so every
 * player in a match gets exactly the same picture) and can be rendered at any
 * resolution, including small menu thumbnails.
 */

export type ArtThemeId = 'sunset' | 'aurora' | 'crystal' | 'synthwave';

export interface ArtTheme {
  id: ArtThemeId;
  name: string;
  description: string;
}

export const ART_THEMES: ArtTheme[] = [
  { id: 'sunset', name: 'Gün Batımı', description: 'Katmanlı dağlar ve göl' },
  { id: 'aurora', name: 'Kutup Işıkları', description: 'Karlı orman ve aurora' },
  { id: 'crystal', name: 'Kristal', description: 'Renkli low-poly desen' },
  { id: 'synthwave', name: 'Neon Şehir', description: 'Retro gece manzarası' },
];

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
