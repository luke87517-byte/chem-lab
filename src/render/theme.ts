// Centralized render palette — keep in sync with the CSS variables so the
// canvas and the chrome read as one instrument. Shared visual language with
// the other SimLab modules (FieldLab / FlowLab / StressLab / QuantumLab).

import type { MolKind } from '../sim/types';

export const THEME = {
  bg: '#05070d',
  grid: 'rgba(110, 170, 255, 0.05)',
  gridBright: 'rgba(110, 170, 255, 0.1)',
  cyan: '#53e0ff',
  violet: '#a06bff',
  magenta: '#ff5ad0',
  amber: '#ff9a3c',
  ok: '#6dffb8',
  warn: '#ffd278',
  danger: '#ff7a5a',
  text: '#d7e4f5',
  textDim: '#7d8fa8',
};

export const KIND_COLOR: Record<MolKind, string> = {
  A: '#53e0ff', // cyan
  B: '#ff5ad0', // magenta
  C: '#6dffb8', // green — the product pops
  CAT: '#ffd278', // amber catalyst sites
  INERT: '#7d8fa8',
};

export function withAlpha(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Returns hex so the result stays compatible with withAlpha/getGlowSprite.
export function lerpColor(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Defensive reset: if a previous frame bailed mid-draw, don't inherit its state.
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  ctx.fillStyle = THEME.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = THEME.grid;
  ctx.lineWidth = 1;
  const step = 48;
  ctx.beginPath();
  for (let x = step; x < w; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = step; y < h; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();
}

// Soft radial glow sprite used for additive point rendering.
const spriteCache = new Map<string, HTMLCanvasElement>();
export function getGlowSprite(color: string): HTMLCanvasElement {
  const cached = spriteCache.get(color);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.25, withAlpha(color, 0.85));
  grad.addColorStop(0.6, withAlpha(color, 0.25));
  grad.addColorStop(1, withAlpha(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 48, 48);
  spriteCache.set(color, c);
  return c;
}
