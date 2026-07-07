// Small canvas chart helpers for the side-panel graphs and probe cards.

import { THEME, withAlpha } from './theme';

export interface Series {
  data: number[];
  color: string;
  label?: string;
}

/** Draw one or more series as glowing lines, auto-scaled to a shared range. */
export function drawLineChart(canvas: HTMLCanvasElement, series: Series[], opts?: { min?: number; max?: number; fill?: boolean }): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  let lo = opts?.min ?? Infinity;
  let hi = opts?.max ?? -Infinity;
  if (opts?.min === undefined || opts?.max === undefined) {
    for (const s of series) {
      for (const v of s.data) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (!isFinite(lo)) {
      lo = 0;
      hi = 1;
    }
    if (hi - lo < 1e-6) hi = lo + 1;
    const pad = (hi - lo) * 0.1;
    lo -= pad;
    hi += pad;
    if (opts?.min !== undefined) lo = opts.min;
    if (opts?.max !== undefined) hi = opts.max;
  }

  // faint gridlines
  ctx.strokeStyle = 'rgba(110, 170, 255, 0.08)';
  ctx.beginPath();
  for (let i = 1; i < 3; i++) {
    ctx.moveTo(0, (h / 3) * i + 0.5);
    ctx.lineTo(w, (h / 3) * i + 0.5);
  }
  ctx.stroke();

  for (const s of series) {
    const n = s.data.length;
    if (n < 2) continue;
    const toX = (i: number) => (i / (n - 1)) * (w - 2) + 1;
    const toY = (v: number) => h - 2 - ((v - lo) / (hi - lo)) * (h - 4);
    if (opts?.fill) {
      ctx.beginPath();
      ctx.moveTo(toX(0), h);
      for (let i = 0; i < n; i++) ctx.lineTo(toX(i), toY(s.data[i]));
      ctx.lineTo(toX(n - 1), h);
      ctx.closePath();
      ctx.fillStyle = withAlpha(s.color, 0.12);
      ctx.fill();
    }
    ctx.strokeStyle = s.color;
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 5;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = toX(i);
      const y = toY(s.data[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1;
  }

  // legend
  let lx = 5;
  ctx.font = '8px ui-monospace, monospace';
  ctx.textAlign = 'left';
  for (const s of series) {
    if (!s.label) continue;
    ctx.fillStyle = s.color;
    ctx.fillText(s.label, lx, 9);
    lx += ctx.measureText(s.label).width + 10;
  }
  ctx.fillStyle = THEME.textDim;
  ctx.textAlign = 'right';
  ctx.fillText(fmt(hi), w - 3, 9);
  ctx.fillText(fmt(lo), w - 3, h - 3);
}

function fmt(v: number): string {
  if (Math.abs(v) >= 1000) return (v / 1000).toFixed(1) + 'k';
  if (Math.abs(v) >= 10) return v.toFixed(0);
  return v.toFixed(1);
}

/** Simple x/y scatter-line for (v, pH)-style curves. */
export function drawXYChart(
  canvas: HTMLCanvasElement,
  points: { x: number; y: number }[],
  color: string,
  yMin: number,
  yMax: number,
  guideX?: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (points.length < 2) return;
  const xMax = Math.max(...points.map((p) => p.x), guideX ?? 0, 1) * 1.05;
  const toX = (x: number) => (x / xMax) * (w - 4) + 2;
  const toY = (y: number) => h - 2 - ((y - yMin) / (yMax - yMin)) * (h - 4);
  if (guideX !== undefined) {
    ctx.strokeStyle = withAlpha(THEME.warn, 0.4);
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(toX(guideX), 0);
    ctx.lineTo(toX(guideX), h);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 5;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(toX(p.x), toY(p.y));
    else ctx.lineTo(toX(p.x), toY(p.y));
  });
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1;
}
