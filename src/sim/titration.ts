// Conceptual acid/base titration model.
// Educational only: abstract "Acid" and "Base" species, no real reagents,
// no preparation procedures. pH comes from a simplified charge-balance solve.

import { clamp } from './types';

export interface TitrationPoint {
  v: number; // titrant volume added (mL)
  ph: number;
}

export interface FallingDrop {
  y: number; // 0 at burette tip, 1 at liquid surface
  speed: number;
}

const KW = 1e-14;
const CONC_ANALYTE = 0.1; // mol/L, fixed abstract concentration
const CONC_TITRANT = 0.1;

// Map a 0..1 "strength" slider onto a dissociation constant.
// 1 -> effectively strong (huge Ka), 0.2 -> classic weak acid territory.
function strengthToK(s: number): number {
  const pK = 8.5 - 9.5 * clamp(s, 0, 1); // pK from 8.5 (very weak) to -1 (strong)
  return Math.pow(10, -pK);
}

/**
 * Solve pH for a mix of a monoprotic acid (Ka) and base (Kb) via bisection on
 * the charge balance: h + [BH+] - [OH-] - [A-] = 0.
 * f(h) is monotone increasing in h, so bisection is robust for any combo.
 */
export function solvePH(caMol: number, ka: number, cbMol: number, kb: number, totalVolL: number): number {
  if (totalVolL <= 0) return 7;
  const ca = caMol / totalVolL;
  const cb = cbMol / totalVolL;
  const kaBH = KW / kb; // conjugate acid of the base
  const f = (h: number): number => {
    const aMinus = (ca * ka) / (ka + h);
    const bhPlus = (cb * h) / (h + kaBH);
    return h + bhPlus - KW / h - aMinus;
  };
  let lo = 1e-14;
  let hi = 1;
  for (let i = 0; i < 80; i++) {
    const mid = Math.sqrt(lo * hi); // bisect in log space
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  return -Math.log10(Math.sqrt(lo * hi));
}

export class TitrationSim {
  vAdded = 0; // mL of titrant delivered
  ph = 7;
  curve: TitrationPoint[] = [];
  drops: FallingDrop[] = [];
  pendingDrops = 0;
  autoDrip = false;
  private dripTimer = 0;
  splash = 0; // 0..1 splash animation intensity

  // configuration mirrors SimParams each step
  acidStrength = 1;
  baseStrength = 1;
  initialVolume = 40;
  dropSize = 1;
  titrantIsAcid = false;

  reset(): void {
    this.vAdded = 0;
    this.curve = [];
    this.drops = [];
    this.pendingDrops = 0;
    this.autoDrip = false;
    this.dripTimer = 0;
    this.splash = 0;
    this.recompute();
    this.curve.push({ v: 0, ph: this.ph });
  }

  addDrops(n: number): void {
    this.pendingDrops += n;
  }

  /** Volume at the equivalence point (mL) — same abstract concentrations, so it equals the analyte volume. */
  equivalenceVolume(): number {
    return (this.initialVolume * CONC_ANALYTE) / CONC_TITRANT;
  }

  step(dt: number): void {
    this.splash = Math.max(0, this.splash - dt * 3);

    if (this.autoDrip) {
      this.dripTimer += dt;
      const interval = 0.16;
      while (this.dripTimer > interval) {
        this.dripTimer -= interval;
        // stop auto-drip well past equivalence so the curve completes but doesn't run forever
        if (this.vAdded < this.equivalenceVolume() * 2.2) this.pendingDrops += 1;
        else this.autoDrip = false;
      }
    }

    // release queued drops with a small spacing so they fall as a stream
    if (this.pendingDrops > 0 && (this.drops.length === 0 || this.drops[this.drops.length - 1].y > 0.28)) {
      this.drops.push({ y: 0, speed: 1.6 });
      this.pendingDrops -= 1;
    }

    for (const d of this.drops) {
      d.speed += dt * 4.5;
      d.y += d.speed * dt;
    }
    let landed = 0;
    this.drops = this.drops.filter((d) => {
      if (d.y >= 1) {
        landed += 1;
        return false;
      }
      return true;
    });
    if (landed > 0) {
      this.vAdded += landed * this.dropSize;
      this.splash = 1;
      this.recompute();
      this.curve.push({ v: this.vAdded, ph: this.ph });
      if (this.curve.length > 600) this.curve.shift();
    }
  }

  recompute(): void {
    const vAnalyteL = this.initialVolume / 1000;
    const vTitrantL = this.vAdded / 1000;
    const total = vAnalyteL + vTitrantL;
    // analyte in the beaker vs titrant from the burette
    const analyteMol = CONC_ANALYTE * vAnalyteL;
    const titrantMol = CONC_TITRANT * vTitrantL;
    let caMol: number, ka: number, cbMol: number, kb: number;
    if (this.titrantIsAcid) {
      // beaker holds base, acid drips in
      cbMol = analyteMol;
      kb = strengthToK(this.baseStrength);
      caMol = titrantMol;
      ka = strengthToK(this.acidStrength);
    } else {
      caMol = analyteMol;
      ka = strengthToK(this.acidStrength);
      cbMol = titrantMol;
      kb = strengthToK(this.baseStrength);
    }
    this.ph = clamp(solvePH(caMol, ka, cbMol, kb, total), 0, 14);
  }
}

/** Universal-indicator style color for a given pH. */
export function phColor(ph: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [0, [255, 60, 70]],
    [3, [255, 122, 60]],
    [5, [255, 210, 90]],
    [7, [110, 235, 130]],
    [9, [70, 200, 235]],
    [11, [90, 120, 255]],
    [14, [170, 80, 240]],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    if (ph <= p1) {
      const t = clamp((ph - p0) / (p1 - p0), 0, 1);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * t),
        Math.round(c0[1] + (c1[1] - c0[1]) * t),
        Math.round(c0[2] + (c1[2] - c0[2]) * t),
      ];
    }
  }
  return stops[stops.length - 1][1];
}
