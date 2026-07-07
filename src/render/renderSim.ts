// Main canvas renderer. Draws the particle world in the selected view mode,
// plus mode-specific overlays: gas piston + gauge, phase meter + heating
// curve, energy landscape, titration beaker, bond builder structure.

import type { ChemEngine, Particle } from '../sim/engine';
import { ELEMENTS } from '../sim/molecule';
import { phColor } from '../sim/titration';
import { WORLD_W, WORLD_H, clamp, type Probe, type Tool, type ViewMode } from '../sim/types';
import { drawGrid, getGlowSprite, lerpColor, withAlpha, KIND_COLOR, THEME } from './theme';

export interface RenderState {
  view: ViewMode;
  tool: Tool;
  probes: Probe[];
  hoverAtom: string | null;
  bondDrag: { fromId: string; x: number; y: number } | null;
  wallClock: number; // seconds, for idle animations
}

export function renderSim(ctx: CanvasRenderingContext2D, engine: ChemEngine, rs: RenderState): void {
  drawGrid(ctx, WORLD_W, WORLD_H);

  switch (engine.mode) {
    case 'titration':
      renderTitration(ctx, engine, rs);
      break;
    case 'bonds':
      renderBuilder(ctx, engine, rs);
      break;
    case 'energy':
      if (rs.view === 'landscape') {
        renderParticleWorld(ctx, engine, rs, { x: 0, y: 0, w: WORLD_W * 0.58, h: WORLD_H });
        renderLandscape(ctx, engine, rs, { x: WORLD_W * 0.58 + 14, y: 30, w: WORLD_W * 0.42 - 28, h: WORLD_H - 60 });
      } else {
        renderParticleWorld(ctx, engine, rs, { x: 0, y: 0, w: WORLD_W, h: WORLD_H });
      }
      break;
    default:
      renderParticleWorld(ctx, engine, rs, { x: 0, y: 0, w: WORLD_W, h: WORLD_H });
      if (rs.view === 'landscape') {
        renderLandscape(ctx, engine, rs, { x: WORLD_W - 320, y: 20, w: 300, h: 200 });
      }
      if (engine.mode === 'gas') renderGasOverlay(ctx, engine);
      if (engine.mode === 'phase') renderPhaseOverlay(ctx, engine);
      break;
  }

  renderProbes(ctx, rs.probes, engine);
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ------------------------------------------------------------ particles

function renderParticleWorld(ctx: CanvasRenderingContext2D, engine: ChemEngine, rs: RenderState, rect: Rect): void {
  const sx = rect.w / WORLD_W;
  const sy = rect.h / WORLD_H;
  ctx.save();
  ctx.translate(rect.x, rect.y);
  ctx.scale(sx, sy);

  if (rs.view === 'temperature' || rs.view === 'concentration' || rs.view === 'pressure') {
    renderHeatmap(ctx, engine, rs.view);
  }

  let neighborCounts: number[] | null = null;
  if (rs.view === 'phase' || rs.view === 'bonds') {
    neighborCounts = engine.neighborCounts(27);
  }

  // bond/cluster links
  if (rs.view === 'bonds' || rs.view === 'phase') {
    ctx.strokeStyle = withAlpha(THEME.cyan, 0.28);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const pts = engine.particles;
    const linkR2 = 27 * 27;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j].x - pts[i].x;
        const dy = pts[j].y - pts[i].y;
        if (Math.abs(dx) > 27 || Math.abs(dy) > 27) continue;
        if (dx * dx + dy * dy < linkR2) {
          ctx.moveTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[j].x, pts[j].y);
        }
      }
    }
    ctx.stroke();
  }

  // trails
  if (engine.params.trails) {
    ctx.lineWidth = 1.4;
    for (const pt of engine.particles) {
      if (pt.trail.length < 4) continue;
      ctx.strokeStyle = withAlpha(KIND_COLOR[pt.kind], 0.16);
      ctx.beginPath();
      ctx.moveTo(pt.trail[0], pt.trail[1]);
      for (let i = 2; i < pt.trail.length; i += 2) ctx.lineTo(pt.trail[i], pt.trail[i + 1]);
      ctx.stroke();
    }
  }

  // glow pass (additive)
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < engine.particles.length; i++) {
    const pt = engine.particles[i];
    const color = particleColor(pt, engine, rs.view, neighborCounts ? neighborCounts[i] : 0);
    const sprite = getGlowSprite(color);
    const glowR = pt.r * (2.6 + pt.flash * 5);
    ctx.globalAlpha = 0.55 + pt.flash;
    ctx.drawImage(sprite, pt.x - glowR, pt.y - glowR, glowR * 2, glowR * 2);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // crisp cores
  for (let i = 0; i < engine.particles.length; i++) {
    const pt = engine.particles[i];
    const color = particleColor(pt, engine, rs.view, neighborCounts ? neighborCounts[i] : 0);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    if (pt.kind === 'CAT') {
      ctx.strokeStyle = withAlpha(THEME.warn, 0.8);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r + 4 + Math.sin(rs.wallClock * 4 + i) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();

  // frame
  ctx.strokeStyle = withAlpha(THEME.cyan, 0.14);
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
}

// Quantize color ramps to 20 steps so the glow-sprite cache stays small.
function q(t: number): number {
  return Math.round(clamp(t, 0, 1) * 20) / 20;
}

function particleColor(pt: Particle, engine: ChemEngine, view: ViewMode, neighbors: number): string {
  if (view === 'energy') {
    const v2 = pt.vx * pt.vx + pt.vy * pt.vy;
    const t = clamp(v2 / (49 * 900), 0, 1); // normalize vs ~900 K worth of speed
    return lerpColor([50, 110, 255], [255, 235, 235], q(Math.sqrt(t)));
  }
  if (view === 'phase') {
    // ordered/slow = cyan solid, free/fast = magenta gas
    const speed = Math.hypot(pt.vx, pt.vy);
    const solidness = clamp(neighbors / 5 - speed / 700, 0, 1);
    return lerpColor([255, 90, 208], [83, 224, 255], q(solidness));
  }
  if (engine.mode === 'gas') {
    const speed = Math.hypot(pt.vx, pt.vy);
    return lerpColor([83, 224, 255], [255, 154, 60], q(speed / 500));
  }
  return KIND_COLOR[pt.kind];
}

function renderHeatmap(ctx: CanvasRenderingContext2D, engine: ChemEngine, view: ViewMode): void {
  const cols = 24;
  const rows = 15;
  const cw = WORLD_W / cols;
  const ch = WORLD_H / rows;
  const val = new Float32Array(cols * rows);
  const alt = new Float32Array(cols * rows); // product density for concentration view
  for (const pt of engine.particles) {
    const cx = clamp(Math.floor(pt.x / cw), 0, cols - 1);
    const cy = clamp(Math.floor(pt.y / ch), 0, rows - 1);
    const i = cy * cols + cx;
    if (view === 'temperature' || view === 'pressure') {
      val[i] += pt.vx * pt.vx + pt.vy * pt.vy;
    } else {
      if (pt.kind === 'C') alt[i] += 1;
      else val[i] += 1;
    }
  }
  let max = 1;
  for (let i = 0; i < val.length; i++) max = Math.max(max, val[i], alt[i] * 1.5);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const i = cy * cols + cx;
      if (view === 'concentration') {
        const r = clamp(val[i] / max, 0, 1);
        const g = clamp((alt[i] * 1.5) / max, 0, 1);
        if (r < 0.02 && g < 0.02) continue;
        ctx.fillStyle = `rgba(${Math.round(60 + 195 * g)}, ${Math.round(120 * r + 60 * g)}, ${Math.round(220 * r + 130 * g)}, ${0.16 + 0.3 * Math.max(r, g)})`;
      } else {
        const t = clamp(val[i] / max, 0, 1);
        if (t < 0.02) continue;
        ctx.fillStyle = `rgba(${Math.round(70 + 185 * t)}, ${Math.round(40 + 90 * t)}, ${Math.round(160 - 100 * t + 95)}, ${0.1 + 0.32 * t})`;
      }
      ctx.fillRect(cx * cw, cy * ch, cw + 1, ch + 1);
    }
  }
}

// ------------------------------------------------------------ gas overlay

function renderGasOverlay(ctx: CanvasRenderingContext2D, engine: ChemEngine): void {
  const px = engine.pistonX;
  // piston shaft + face
  ctx.fillStyle = 'rgba(14, 22, 38, 0.92)';
  ctx.fillRect(px, 0, WORLD_W - px, WORLD_H);
  const grad = ctx.createLinearGradient(px - 4, 0, px + 14, 0);
  grad.addColorStop(0, withAlpha(THEME.cyan, 0.7));
  grad.addColorStop(1, 'rgba(20, 30, 50, 0.9)');
  ctx.fillStyle = grad;
  ctx.fillRect(px - 3, 0, 16, WORLD_H);
  ctx.strokeStyle = withAlpha(THEME.cyan, 0.5);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px, 0);
  ctx.lineTo(px, WORLD_H);
  ctx.stroke();
  // handle bars
  ctx.strokeStyle = withAlpha(THEME.textDim, 0.6);
  ctx.lineWidth = 4;
  for (const fy of [0.32, 0.5, 0.68]) {
    ctx.beginPath();
    ctx.moveTo(px + 14, WORLD_H * fy);
    ctx.lineTo(Math.min(px + 90, WORLD_W - 8), WORLD_H * fy);
    ctx.stroke();
  }

  // pressure gauge (top-right of chamber)
  const gx = Math.min(px, WORLD_W) - 74;
  const gy = 74;
  const p = clamp(engine.stats.pressure / 60, 0, 1);
  ctx.beginPath();
  ctx.arc(gx, gy, 46, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 12, 22, 0.85)';
  ctx.fill();
  ctx.strokeStyle = withAlpha(THEME.cyan, 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // arc scale
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  ctx.beginPath();
  ctx.arc(gx, gy, 36, a0, a1);
  ctx.strokeStyle = withAlpha(THEME.textDim, 0.4);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(gx, gy, 36, a0, a0 + (a1 - a0) * p);
  ctx.strokeStyle = p > 0.75 ? THEME.danger : p > 0.5 ? THEME.amber : THEME.cyan;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  // needle
  const na = a0 + (a1 - a0) * p;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + Math.cos(na) * 32, gy + Math.sin(na) * 32);
  ctx.strokeStyle = THEME.text;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = THEME.textDim;
  ctx.font = '9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PRESSURE', gx, gy + 24);
  ctx.fillStyle = THEME.text;
  ctx.font = 'bold 13px ui-monospace, monospace';
  ctx.fillText(engine.stats.pressure.toFixed(1), gx, gy + 6);
}

// ------------------------------------------------------------ phase overlay

function renderPhaseOverlay(ctx: CanvasRenderingContext2D, engine: ChemEngine): void {
  // phase meter: solid -> liquid -> gas
  const x = 24;
  const y = 26;
  const w = 240;
  const t = clamp((engine.phaseT - 20) / 700, 0, 1);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, withAlpha(THEME.cyan, 0.85));
  grad.addColorStop(0.35, withAlpha(THEME.ok, 0.85));
  grad.addColorStop(1, withAlpha(THEME.magenta, 0.85));
  ctx.fillStyle = 'rgba(8, 12, 22, 0.8)';
  ctx.fillRect(x - 8, y - 16, w + 16, 44);
  ctx.strokeStyle = withAlpha(THEME.cyan, 0.2);
  ctx.strokeRect(x - 7.5, y - 15.5, w + 15, 43);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, 6);
  ctx.fillStyle = THEME.text;
  ctx.beginPath();
  ctx.moveTo(x + w * t, y - 4);
  ctx.lineTo(x + w * t - 5, y - 11);
  ctx.lineTo(x + w * t + 5, y - 11);
  ctx.closePath();
  ctx.fill();
  ctx.font = '9px ui-monospace, monospace';
  ctx.fillStyle = THEME.textDim;
  ctx.textAlign = 'left';
  ctx.fillText('SOLID', x, y + 20);
  ctx.textAlign = 'center';
  ctx.fillText('LIQUID', x + w * 0.42, y + 20);
  ctx.textAlign = 'right';
  ctx.fillText('GAS', x + w, y + 20);
  ctx.textAlign = 'left';
  ctx.fillStyle = THEME.text;
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.fillText(`${engine.stats.phase.toUpperCase()}  ·  ${Math.round(engine.phaseT)} K`, x + w + 22, y + 6);
}

// ------------------------------------------------------------ landscape

function renderLandscape(ctx: CanvasRenderingContext2D, engine: ChemEngine, rs: RenderState, rect: Rect): void {
  const p = engine.params;
  ctx.fillStyle = 'rgba(8, 12, 22, 0.88)';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = withAlpha(THEME.violet, 0.35);
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

  const pad = 34;
  const gx = rect.x + pad;
  const gw = rect.w - pad * 2;
  const gy = rect.y + pad;
  const gh = rect.h - pad * 2;

  // energy scale: reactant level 0, barrier Ea, product deltaE
  const ea = Math.max(p.activationEnergy, 4);
  const dE = p.deltaE;
  const maxE = Math.max(ea, dE, 0) + 22;
  const minE = Math.min(0, dE) - 22;
  const toY = (e: number) => gy + gh - ((e - minE) / (maxE - minE)) * gh;

  // Base level ramps from reactant (0) to product (dE) with a smoothstep;
  // a gaussian hill lifts the path to the barrier height at the midpoint.
  const pathY = (t: number, barrier: number): number => {
    const base = dE * smoothstep(clamp((t - 0.35) / 0.3, 0, 1));
    const hill = Math.exp(-(((t - 0.5) / 0.13) ** 2));
    return base + (barrier - base) * hill;
  };
  const effEa = ea * (1 - 0.6 * p.catalyst);
  const basePts: [number, number][] = [];
  const catPts: [number, number][] = [];
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    basePts.push([gx + t * gw, toY(pathY(t, ea))]);
    catPts.push([gx + t * gw, toY(pathY(t, effEa))]);
  }

  // grid line at reactant level and product level
  ctx.strokeStyle = withAlpha(THEME.textDim, 0.25);
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(gx, toY(0));
  ctx.lineTo(gx + gw, toY(0));
  ctx.moveTo(gx, toY(dE));
  ctx.lineTo(gx + gw, toY(dE));
  ctx.stroke();
  ctx.setLineDash([]);

  // catalyst curve (dashed) under the main one
  if (p.catalyst > 0.03) {
    ctx.strokeStyle = withAlpha(THEME.warn, 0.7);
    ctx.setLineDash([6, 5]);
    drawPath(ctx, catPts);
    ctx.setLineDash([]);
  }

  // main curve with glow
  ctx.shadowColor = THEME.violet;
  ctx.shadowBlur = 10;
  ctx.strokeStyle = THEME.violet;
  ctx.lineWidth = 2.4;
  drawPath(ctx, basePts);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1;

  // Ea arrow
  const peakY = toY(ea);
  ctx.strokeStyle = withAlpha(THEME.cyan, 0.8);
  ctx.beginPath();
  ctx.moveTo(gx + gw * 0.5, toY(0));
  ctx.lineTo(gx + gw * 0.5, peakY);
  ctx.stroke();
  ctx.fillStyle = THEME.cyan;
  ctx.font = '10px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Ea ${p.activationEnergy.toFixed(0)}`, gx + gw * 0.5 + 6, (toY(0) + peakY) / 2);
  if (p.catalyst > 0.03) {
    ctx.fillStyle = THEME.warn;
    ctx.fillText(`cat ${effEa.toFixed(0)}`, gx + gw * 0.5 + 6, (toY(0) + peakY) / 2 + 13);
  }

  // labels
  ctx.fillStyle = THEME.textDim;
  ctx.font = '9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('REACTANTS  A + B', gx + gw * 0.14, toY(0) - 8);
  ctx.fillText('PRODUCT  C', gx + gw * 0.86, toY(dE) - 8);
  ctx.fillText('TRANSITION STATE', gx + gw * 0.5, peakY - 10);
  ctx.fillText('REACTION COORDINATE →', rect.x + rect.w / 2, rect.y + rect.h - 8);
  ctx.save();
  ctx.translate(rect.x + 12, rect.y + rect.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('ENERGY →', 0, 0);
  ctx.restore();
  ctx.fillStyle = dE < 0 ? THEME.ok : THEME.magenta;
  ctx.fillText(dE < 0 ? `EXOTHERMIC  ΔE ${dE.toFixed(0)}` : `ENDOTHERMIC  ΔE +${dE.toFixed(0)}`, gx + gw * 0.5, rect.y + 16);

  // animated sparks riding the barrier for recent reactions
  const now = engine.stats.time;
  for (const ev of engine.events) {
    const age = now - ev.t;
    if (age > 1.3 || age < 0) continue;
    let t = age / 1.3;
    if (!ev.forward) t = 1 - t;
    const px = gx + t * gw;
    const py = toY(pathY(t, effEa));
    const color = ev.forward ? THEME.ok : THEME.magenta;
    ctx.globalCompositeOperation = 'lighter';
    const sprite = getGlowSprite(color);
    ctx.drawImage(sprite, px - 10, py - 10, 20, 20);
    ctx.globalCompositeOperation = 'source-over';
  }
  void rs;
}

function drawPath(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

// ------------------------------------------------------------ titration

function renderTitration(ctx: CanvasRenderingContext2D, engine: ChemEngine, rs: RenderState): void {
  const tit = engine.titration;
  const [r, g, b] = phColor(tit.ph);

  // beaker geometry
  const bx = WORLD_W * 0.30;
  const bw = 250;
  const byTop = 170;
  const byBot = WORLD_H - 56;
  const fillFrac = clamp((tit.initialVolume + tit.vAdded) / 130, 0.2, 0.96);
  const liquidTop = byBot - (byBot - byTop) * fillFrac;

  // burette
  const cx = bx + bw / 2;
  ctx.fillStyle = 'rgba(16, 24, 40, 0.9)';
  ctx.fillRect(cx - 9, 18, 18, 92);
  ctx.strokeStyle = withAlpha(THEME.cyan, 0.4);
  ctx.strokeRect(cx - 9.5, 17.5, 19, 93);
  // titrant inside burette
  ctx.fillStyle = tit.titrantIsAcid ? withAlpha('#ff7a5a', 0.75) : withAlpha('#5a78ff', 0.75);
  ctx.fillRect(cx - 6, 22, 12, 74);
  ctx.fillStyle = THEME.textDim;
  ctx.font = '9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(tit.titrantIsAcid ? 'ACID TITRANT' : 'BASE TITRANT', cx, 132);
  // tip
  ctx.beginPath();
  ctx.moveTo(cx - 5, 110);
  ctx.lineTo(cx + 5, 110);
  ctx.lineTo(cx, 124);
  ctx.closePath();
  ctx.fillStyle = 'rgba(20, 30, 50, 0.95)';
  ctx.fill();

  // falling drops
  ctx.globalCompositeOperation = 'lighter';
  for (const d of tit.drops) {
    const dy = 124 + d.y * (liquidTop - 130);
    const sprite = getGlowSprite(tit.titrantIsAcid ? '#ff7a5a' : '#5a78ff');
    ctx.drawImage(sprite, cx - 7, dy - 7, 14, 14);
  }
  ctx.globalCompositeOperation = 'source-over';

  // liquid with indicator color
  const lg = ctx.createLinearGradient(0, liquidTop, 0, byBot);
  lg.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.55)`);
  lg.addColorStop(1, `rgba(${Math.round(r * 0.5)}, ${Math.round(g * 0.5)}, ${Math.round(b * 0.5)}, 0.75)`);
  ctx.fillStyle = lg;
  ctx.fillRect(bx, liquidTop, bw, byBot - liquidTop);
  // splash ring
  if (tit.splash > 0.02) {
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${tit.splash * 0.9})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, liquidTop, 8 + (1 - tit.splash) * 26, 0, Math.PI, false);
    ctx.stroke();
    ctx.lineWidth = 1;
  }
  // meniscus shimmer
  ctx.strokeStyle = `rgba(${Math.min(255, r + 70)}, ${Math.min(255, g + 70)}, ${Math.min(255, b + 70)}, 0.9)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx, liquidTop);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    ctx.lineTo(bx + bw * t, liquidTop + Math.sin(t * 14 + rs.wallClock * 5) * 1.6);
  }
  ctx.stroke();
  ctx.lineWidth = 1;

  // bubbles rising near neutral for life
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 10; i++) {
    const seed = i * 97.3;
    const t = ((rs.wallClock * (0.12 + (i % 5) * 0.03) + seed) % 1 + 1) % 1;
    const bxp = bx + 24 + ((seed * 13.7) % (bw - 48));
    const byp = byBot - t * (byBot - liquidTop - 8);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.35 * (1 - t)})`;
    ctx.beginPath();
    ctx.arc(bxp, byp, 2.2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  // beaker glass
  ctx.strokeStyle = withAlpha(THEME.text, 0.45);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(bx, byTop - 24);
  ctx.lineTo(bx, byBot);
  ctx.lineTo(bx + bw, byBot);
  ctx.lineTo(bx + bw, byTop - 24);
  ctx.stroke();
  ctx.lineWidth = 1;

  // pH scale strip
  const sx = bx - 66;
  for (let i = 0; i <= 14; i++) {
    const [sr, sg, sb] = phColor(i);
    const sy = byBot - ((byBot - byTop) * i) / 14;
    ctx.fillStyle = `rgba(${sr}, ${sg}, ${sb}, 0.8)`;
    ctx.fillRect(sx, sy - 10, 16, ((byBot - byTop) / 14) * 0.9);
    if (i % 2 === 0) {
      ctx.fillStyle = THEME.textDim;
      ctx.font = '8px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(String(i), sx - 4, sy - 3);
    }
  }
  // marker
  const my = byBot - ((byBot - byTop) * clamp(tit.ph, 0, 14)) / 14;
  ctx.fillStyle = THEME.text;
  ctx.beginPath();
  ctx.moveTo(sx + 20, my - 10);
  ctx.lineTo(sx + 28, my - 14);
  ctx.lineTo(sx + 28, my - 6);
  ctx.closePath();
  ctx.fill();

  // titration curve panel (right side)
  renderTitrationCurve(ctx, engine, { x: WORLD_W * 0.62, y: 60, w: WORLD_W * 0.34, h: WORLD_H - 160 });

  // readout
  ctx.fillStyle = THEME.text;
  ctx.font = 'bold 20px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`pH ${tit.ph.toFixed(2)}`, bx, byBot + 34);
  ctx.fillStyle = THEME.textDim;
  ctx.font = '10px ui-monospace, monospace';
  ctx.fillText(`titrant added: ${tit.vAdded.toFixed(1)} mL   ·   equivalence ≈ ${tit.equivalenceVolume().toFixed(0)} mL`, bx + 110, byBot + 32);
}

function renderTitrationCurve(ctx: CanvasRenderingContext2D, engine: ChemEngine, rect: Rect): void {
  const tit = engine.titration;
  ctx.fillStyle = 'rgba(8, 12, 22, 0.88)';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = withAlpha(THEME.cyan, 0.25);
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  const pad = 30;
  const gx = rect.x + pad;
  const gy = rect.y + 16;
  const gw = rect.w - pad - 14;
  const gh = rect.h - 46;
  const vMax = Math.max(tit.equivalenceVolume() * 2.2, tit.vAdded + 5, 10);
  // equivalence guide
  const eqX = gx + (tit.equivalenceVolume() / vMax) * gw;
  ctx.strokeStyle = withAlpha(THEME.warn, 0.4);
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(eqX, gy);
  ctx.lineTo(eqX, gy + gh);
  ctx.moveTo(gx, gy + gh / 2);
  ctx.lineTo(gx + gw, gy + gh / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // curve
  if (tit.curve.length > 1) {
    ctx.strokeStyle = THEME.cyan;
    ctx.shadowColor = THEME.cyan;
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < tit.curve.length; i++) {
      const pt = tit.curve[i];
      const x = gx + (pt.v / vMax) * gw;
      const y = gy + gh - (pt.ph / 14) * gh;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1;
    // live point
    const last = tit.curve[tit.curve.length - 1];
    const lx = gx + (last.v / vMax) * gw;
    const ly = gy + gh - (last.ph / 14) * gh;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(getGlowSprite(THEME.magenta), lx - 8, ly - 8, 16, 16);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = THEME.textDim;
  ctx.font = '9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TITRANT VOLUME (mL) →', rect.x + rect.w / 2, rect.y + rect.h - 8);
  ctx.save();
  ctx.translate(rect.x + 11, rect.y + rect.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('pH 0 → 14', 0, 0);
  ctx.restore();
  ctx.fillStyle = THEME.warn;
  ctx.textAlign = 'left';
  ctx.fillText('eq. point', eqX + 4, gy + 10);
}

// ------------------------------------------------------------ bond builder

function renderBuilder(ctx: CanvasRenderingContext2D, engine: ChemEngine, rs: RenderState): void {
  const mol = engine.molecule;

  // bonds
  for (const b of mol.bonds) {
    const pa = mol.atoms.find((a) => a.id === b.a);
    const pb = mol.atoms.find((a) => a.id === b.b);
    if (!pa || !pb) continue;
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const d = Math.hypot(dx, dy) || 1;
    const ox = (-dy / d) * 3.5;
    const oy = (dx / d) * 3.5;
    ctx.strokeStyle = withAlpha(THEME.cyan, 0.75);
    ctx.shadowColor = THEME.cyan;
    ctx.shadowBlur = 6;
    ctx.lineWidth = 2.2;
    if (b.order === 1) {
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(pa.x + ox, pa.y + oy);
      ctx.lineTo(pb.x + ox, pb.y + oy);
      ctx.moveTo(pa.x - ox, pa.y - oy);
      ctx.lineTo(pb.x - ox, pb.y - oy);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1;
  }

  // rubber band while dragging a bond
  if (rs.bondDrag) {
    const from = mol.atoms.find((a) => a.id === rs.bondDrag!.fromId);
    if (from) {
      ctx.strokeStyle = withAlpha(THEME.warn, 0.8);
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(rs.bondDrag.x, rs.bondDrag.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // atoms
  for (const a of mol.atoms) {
    const spec = ELEMENTS[a.el];
    const used = mol.usedValence(a.id);
    const satisfied = used === spec.valence;
    ctx.globalCompositeOperation = 'lighter';
    const sprite = getGlowSprite(spec.color);
    const gr = spec.radius * 2.2;
    ctx.globalAlpha = 0.5;
    ctx.drawImage(sprite, a.x - gr, a.y - gr, gr * 2, gr * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(8, 12, 22, 0.9)';
    ctx.beginPath();
    ctx.arc(a.x, a.y, spec.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.color;
    ctx.lineWidth = 2;
    ctx.stroke();
    // valence status ring
    ctx.strokeStyle = satisfied ? withAlpha(THEME.ok, 0.9) : withAlpha(THEME.warn, used > spec.valence ? 1 : 0.55);
    ctx.setLineDash(satisfied ? [] : [3, 4]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, spec.radius + 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    if (a.id === rs.hoverAtom) {
      ctx.strokeStyle = withAlpha(THEME.text, 0.8);
      ctx.beginPath();
      ctx.arc(a.x, a.y, spec.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = spec.color;
    ctx.font = `bold ${a.el.length > 1 ? 12 : 14}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(a.el, a.x, a.y + 1);
    ctx.textBaseline = 'alphabetic';
    // valence dots
    ctx.fillStyle = THEME.textDim;
    ctx.font = '8px ui-monospace, monospace';
    ctx.fillText(`${used}/${spec.valence}`, a.x, a.y + spec.radius + 16);
  }

  if (mol.atoms.length === 0) {
    ctx.fillStyle = withAlpha(THEME.textDim, 0.7);
    ctx.font = '13px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Select an element on the left, then click here to place atoms.', WORLD_W / 2, WORLD_H / 2 - 12);
    ctx.fillText('Bond tool: drag between atoms · drag again = double bond · Erase removes.', WORLD_W / 2, WORLD_H / 2 + 12);
  }
}

// ------------------------------------------------------------ probes

function renderProbes(ctx: CanvasRenderingContext2D, probes: Probe[], engine: ChemEngine): void {
  if (engine.mode === 'bonds') return;
  probes.forEach((probe, i) => {
    ctx.strokeStyle = withAlpha(THEME.ok, 0.75);
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(probe.x, probe.y, 60, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(probe.x - 7, probe.y);
    ctx.lineTo(probe.x + 7, probe.y);
    ctx.moveTo(probe.x, probe.y - 7);
    ctx.lineTo(probe.x, probe.y + 7);
    ctx.stroke();
    ctx.fillStyle = THEME.ok;
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`P${i + 1}`, probe.x + 10, probe.y - 8);
  });
}
