// ChemEngine — the ChemLab simulation core.
// A simplified, stable molecular-dynamics sandbox with abstract species
// (A, B, C, catalyst). Reactions are collision-energy gated with an
// Arrhenius-flavored feel. Everything is tuned for plausible, beautiful,
// educational behavior — not for research accuracy.

import {
  WORLD_W,
  WORLD_H,
  clamp,
  defaultParams,
  QUALITY_MAX_PARTICLES,
  type ExperimentMode,
  type MolKind,
  type Probe,
  type ProbeSample,
  type ReactionEvent,
  type SimParams,
  type SimStats,
} from './types';
import { TitrationSim } from './titration';
import { MoleculeBuilder } from './molecule';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: MolKind;
  r: number;
  flash: number; // reaction flash timer (s)
  collided: number; // recent collision timer, for energy view
  trail: number[]; // flat [x,y,...] ring, newest last
}

// velocity scale: mean speed ~= SPEED_K * sqrt(T) px/s
const SPEED_K = 7;
const EA_SCALE = 420; // maps the 0..100 activation-energy slider onto KE units
const TRAIL_LEN = 14;
const CELL = 44;
const GRID_W = Math.ceil(WORLD_W / CELL);
const GRID_H = Math.ceil(WORLD_H / CELL);
const MELT_T = 130;
const BOIL_T = 430;

function thermalVelocity(temp: number): [number, number] {
  const speed = SPEED_K * Math.sqrt(Math.max(temp, 1)) * (0.5 + Math.random());
  const ang = Math.random() * Math.PI * 2;
  return [Math.cos(ang) * speed, Math.sin(ang) * speed];
}

export class ChemEngine {
  mode: ExperimentMode = 'motion';
  params: SimParams = defaultParams();
  particles: Particle[] = [];
  titration = new TitrationSim();
  molecule = new MoleculeBuilder();
  stats: SimStats = this.freshStats();
  events: ReactionEvent[] = []; // recent reactions, for landscape animation

  // phase-mode internal temperature (driven by heat/cool, with latent plateaus)
  phaseT = 300;

  // gas piston animates toward params.volume
  pistonX = WORLD_W;

  // rolling counters for rate estimates
  private collisionCount = 0;
  private reactionCount = 0;
  private rateWindow = 0;
  private wallImpulse = 0;
  private smoothedPressure = 0;

  private grid: number[][] = [];

  private freshStats(): SimStats {
    return {
      time: 0,
      steps: 0,
      fps: 0,
      temperature: 300,
      pressure: 0,
      countA: 0,
      countB: 0,
      countC: 0,
      countTotal: 0,
      collisionRate: 0,
      reactionRate: 0,
      yieldPct: 0,
      kineticEnergy: 0,
      ph: 7,
      phase: '—',
      energyAdded: 0,
      pvOverNT: 0,
    };
  }

  setMode(mode: ExperimentMode): void {
    this.mode = mode;
    this.reset();
  }

  setParams(p: SimParams): void {
    this.params = p;
  }

  /** Rebuild the particle population for the current mode + params. */
  reset(): void {
    const p = this.params;
    this.stats = this.freshStats();
    this.events = [];
    this.collisionCount = 0;
    this.reactionCount = 0;
    this.rateWindow = 0;
    this.wallImpulse = 0;
    this.smoothedPressure = 0;
    this.particles = [];
    this.phaseT = p.temperature;
    this.pistonX = WORLD_W * (this.mode === 'gas' ? p.volume : 1);
    const maxN = QUALITY_MAX_PARTICLES[p.quality];

    if (this.mode === 'titration') {
      this.titration.reset();
      return;
    }
    if (this.mode === 'bonds') return;

    if (this.mode === 'kinetics' || this.mode === 'energy' || this.mode === 'equilibrium') {
      const nA = Math.min(Math.round(p.concA), Math.floor(maxN / 2));
      const nB = Math.min(Math.round(p.concB), Math.floor(maxN / 2));
      this.spawn('A', nA);
      this.spawn('B', nB);
      this.syncCatalysts();
    } else {
      const n = Math.min(p.targetCount, maxN);
      if (this.mode === 'motion') {
        this.spawn('A', Math.round(n * 0.55));
        this.spawn('B', n - Math.round(n * 0.55));
      } else if (this.mode === 'phase') {
        // start clustered in the lower middle so low-T presets read as a solid
        for (let i = 0; i < n; i++) {
          const cols = Math.ceil(Math.sqrt(n * 1.4));
          const col = i % cols;
          const row = Math.floor(i / cols);
          const px = WORLD_W / 2 + (col - cols / 2) * 24 + (row % 2) * 12;
          const py = WORLD_H - 60 - row * 21;
          const [vx, vy] = thermalVelocity(p.temperature * 0.4);
          this.particles.push(this.makeParticle('A', px, py, vx, vy));
        }
      } else {
        this.spawn('A', n);
      }
    }
  }

  clear(): void {
    this.particles = [];
    this.titration.reset();
    this.molecule.clear();
    this.stats = this.freshStats();
    this.events = [];
  }

  private makeParticle(kind: MolKind, x: number, y: number, vx: number, vy: number): Particle {
    const r = kind === 'C' ? 8.5 : kind === 'CAT' ? 10 : kind === 'B' ? 6.5 : 7;
    return { x, y, vx, vy, kind, r, flash: 0, collided: 0, trail: [] };
  }

  spawn(kind: MolKind, n: number): void {
    const maxX = this.mode === 'gas' ? this.pistonX : WORLD_W;
    for (let i = 0; i < n; i++) {
      const [vx, vy] = thermalVelocity(this.params.temperature);
      this.particles.push(
        this.makeParticle(kind, 20 + Math.random() * (maxX - 40), 20 + Math.random() * (WORLD_H - 40), vx, vy),
      );
    }
  }

  removeKind(kind: MolKind, n: number): void {
    let removed = 0;
    this.particles = this.particles.filter((pt) => {
      if (pt.kind === kind && removed < n) {
        removed += 1;
        return false;
      }
      return true;
    });
  }

  /** Keep visible catalyst dots in sync with the catalyst slider. */
  syncCatalysts(): void {
    const want = this.params.catalyst > 0.02 ? Math.max(2, Math.round(this.params.catalyst * 10)) : 0;
    const have = this.particles.filter((pt) => pt.kind === 'CAT').length;
    if (have < want) this.spawn('CAT', want - have);
    else if (have > want) this.removeKind('CAT', have - want);
  }

  private reactionsEnabled(): boolean {
    return this.mode === 'kinetics' || this.mode === 'energy' || this.mode === 'equilibrium';
  }

  private targetTemp(): number {
    return this.mode === 'phase' ? this.phaseT : this.params.temperature;
  }

  /** Advance the simulation by dt seconds (already sim-speed scaled by caller). */
  step(dt: number): void {
    const p = this.params;
    this.stats.steps += 1;
    this.stats.time += dt;
    this.rateWindow += dt;

    if (this.mode === 'titration') {
      this.titration.acidStrength = p.acidStrength;
      this.titration.baseStrength = p.baseStrength;
      this.titration.initialVolume = p.initialVolume;
      this.titration.dropSize = p.dropSize;
      this.titration.titrantIsAcid = p.titrantIsAcid;
      this.titration.step(dt);
      this.stats.ph = this.titration.ph;
      this.finishStats(dt);
      return;
    }
    if (this.mode === 'bonds') {
      this.molecule.step(dt, null);
      this.finishStats(dt);
      return;
    }

    if (this.mode === 'phase') this.stepPhaseTemperature(dt);
    if (this.mode === 'gas') {
      // animate the piston toward the requested volume, nudging particles inward
      const targetX = WORLD_W * clamp(p.volume, 0.3, 1);
      this.pistonX += (targetX - this.pistonX) * Math.min(1, dt * 6);
    }

    const maxX = this.mode === 'gas' ? this.pistonX : WORLD_W;
    const T = this.targetTemp();

    this.applyForces(dt);

    // Brownian jitter — always on a little in phase/motion for life, full when enabled
    const brown = p.brownian ? 1 : 0;
    if (brown > 0) {
      const sigma = SPEED_K * Math.sqrt(Math.max(T, 1)) * 2.4 * brown;
      for (const pt of this.particles) {
        pt.vx += (Math.random() - 0.5) * sigma * dt * 10;
        pt.vy += (Math.random() - 0.5) * sigma * dt * 10;
      }
    }

    // integrate + walls
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.flash = Math.max(0, pt.flash - dt);
      pt.collided = Math.max(0, pt.collided - dt);
      if (pt.x < pt.r) {
        pt.x = pt.r;
        pt.vx = Math.abs(pt.vx);
        this.wallImpulse += Math.abs(pt.vx);
      } else if (pt.x > maxX - pt.r) {
        pt.x = maxX - pt.r;
        pt.vx = -Math.abs(pt.vx);
        this.wallImpulse += Math.abs(pt.vx);
      }
      if (pt.y < pt.r) {
        pt.y = pt.r;
        pt.vy = Math.abs(pt.vy);
        this.wallImpulse += Math.abs(pt.vy);
      } else if (pt.y > WORLD_H - pt.r) {
        pt.y = WORLD_H - pt.r;
        pt.vy = -Math.abs(pt.vy);
        this.wallImpulse += Math.abs(pt.vy);
      }
    }

    this.collide(dt);
    this.unimolecular(dt);
    this.thermostat(dt, T);
    this.updateTrails();
    this.finishStats(dt);
  }

  /** Pairwise attraction/repulsion via a uniform grid; O(n · neighbors). */
  private applyForces(dt: number): void {
    const p = this.params;
    const attract = this.mode === 'gas' ? 0 : p.attraction * (this.mode === 'phase' ? 1.6 : 1);
    const repel = p.repulsion;
    if (attract <= 0.001 && repel <= 0.001) return;
    this.buildGrid();
    const cutoff = 42;
    const cutoff2 = cutoff * cutoff;
    this.forEachPair(cutoff, (a, b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > cutoff2 || d2 < 0.01) return;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // short-range soft repulsion + mid-range attraction (LJ-flavored)
      const overlap = a.r + b.r + 2 - d;
      let f = 0;
      if (overlap > 0) f = -overlap * 900 * (0.3 + repel);
      else {
        const bond = this.mode === 'phase' ? 0.4 + p.bondStrength : 1;
        f = attract * bond * 5200 * (1 - d / cutoff);
      }
      const fx = nx * f * dt;
      const fy = ny * f * dt;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    });
  }

  private buildGrid(): void {
    if (this.grid.length !== GRID_W * GRID_H) {
      this.grid = Array.from({ length: GRID_W * GRID_H }, () => []);
    } else {
      for (const cell of this.grid) cell.length = 0;
    }
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      const cx = clamp(Math.floor(pt.x / CELL), 0, GRID_W - 1);
      const cy = clamp(Math.floor(pt.y / CELL), 0, GRID_H - 1);
      this.grid[cy * GRID_W + cx].push(i);
    }
  }

  private forEachPair(cutoff: number, fn: (a: Particle, b: Particle) => void): void {
    const reach = Math.ceil(cutoff / CELL);
    for (let cy = 0; cy < GRID_H; cy++) {
      for (let cx = 0; cx < GRID_W; cx++) {
        const cell = this.grid[cy * GRID_W + cx];
        if (!cell.length) continue;
        for (let oy = 0; oy <= reach; oy++) {
          for (let ox = -reach; ox <= reach; ox++) {
            if (oy === 0 && ox < 0) continue;
            const nx = cx + ox;
            const ny = cy + oy;
            if (nx < 0 || nx >= GRID_W || ny >= GRID_H) continue;
            const other = this.grid[ny * GRID_W + nx];
            const same = ox === 0 && oy === 0;
            for (let i = 0; i < cell.length; i++) {
              const start = same ? i + 1 : 0;
              for (let j = start; j < other.length; j++) {
                fn(this.particles[cell[i]], this.particles[other[j]]);
              }
            }
          }
        }
      }
    }
  }

  /** Hard-sphere collisions + collision-energy-gated reactions. */
  private collide(dt: number): void {
    this.buildGrid();
    const react = this.reactionsEnabled();
    const p = this.params;
    const toRemove = new Set<Particle>();
    const toAdd: Particle[] = [];
    const cats = p.catalyst > 0.02 ? this.particles.filter((pt) => pt.kind === 'CAT') : [];

    this.forEachPair(26, (a, b) => {
      if (toRemove.has(a) || toRemove.has(b)) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 > rr * rr || d2 < 1e-6) return;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // separate overlap
      const push = (rr - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      // elastic exchange along the normal (equal masses)
      const dvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (dvn < 0) {
        a.vx += dvn * nx;
        a.vy += dvn * ny;
        b.vx -= dvn * nx;
        b.vy -= dvn * ny;
        this.collisionCount += 1;
        a.collided = 0.3;
        b.collided = 0.3;

        // A + B -> C when the collision carries enough energy
        if (react && ((a.kind === 'A' && b.kind === 'B') || (a.kind === 'B' && b.kind === 'A'))) {
          const relVx = b.vx - a.vx;
          const relVy = b.vy - a.vy;
          const ke = 0.25 * (relVx * relVx + relVy * relVy); // reduced mass 1/2
          let ea = p.activationEnergy * EA_SCALE * (1 - 0.6 * p.catalyst);
          // extra local boost when the collision happens near a catalyst site
          if (cats.length) {
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            for (const c of cats) {
              if ((c.x - mx) ** 2 + (c.y - my) ** 2 < 3600) {
                ea *= 0.5;
                break;
              }
            }
          }
          if (ke > ea && Math.random() < p.reactionProb) {
            toRemove.add(a);
            toRemove.add(b);
            const cvx = (a.vx + b.vx) / 2;
            const cvy = (a.vy + b.vy) / 2;
            const c = this.makeParticle('C', (a.x + b.x) / 2, (a.y + b.y) / 2, cvx, cvy);
            // exothermic reactions release energy as extra speed; endothermic absorb it
            const dE = -p.deltaE * EA_SCALE;
            const speed = Math.hypot(cvx, cvy);
            const newSpeed = Math.sqrt(Math.max(400, speed * speed + dE));
            const ang = Math.atan2(cvy, cvx);
            c.vx = Math.cos(ang) * newSpeed;
            c.vy = Math.sin(ang) * newSpeed;
            c.flash = 0.5;
            toAdd.push(c);
            this.reactionCount += 1;
            this.pushEvent(true);
          }
        }
      }
    });

    if (toRemove.size) this.particles = this.particles.filter((pt) => !toRemove.has(pt));
    if (toAdd.length) this.particles.push(...toAdd);
    void dt;
  }

  /** Reverse reaction C -> A + B and other per-particle processes. */
  private unimolecular(dt: number): void {
    const p = this.params;
    if (!this.reactionsEnabled()) return;
    const reversible = p.reversible || this.mode === 'equilibrium';
    if (!reversible) return;
    const T = Math.max(this.stats.temperature, 1);
    // reverse barrier grows for exothermic reactions (Ea_rev = Ea - ΔE)
    const eaRev = Math.max(4, p.activationEnergy - p.deltaE);
    const kRev = (3.2 * Math.exp((-eaRev * 11) / T)) / Math.max(p.keq, 0.05);
    const toAdd: Particle[] = [];
    const toRemove = new Set<Particle>();
    for (const pt of this.particles) {
      if (pt.kind !== 'C') continue;
      if (Math.random() < kRev * dt) {
        toRemove.add(pt);
        const ang = Math.random() * Math.PI * 2;
        const sp = Math.max(60, Math.hypot(pt.vx, pt.vy));
        const a = this.makeParticle('A', pt.x - 6, pt.y, pt.vx + Math.cos(ang) * sp * 0.7, pt.vy + Math.sin(ang) * sp * 0.7);
        const b = this.makeParticle('B', pt.x + 6, pt.y, pt.vx - Math.cos(ang) * sp * 0.7, pt.vy - Math.sin(ang) * sp * 0.7);
        a.flash = 0.4;
        b.flash = 0.4;
        toAdd.push(a, b);
        this.pushEvent(false);
      }
    }
    if (toRemove.size) {
      this.particles = this.particles.filter((pt) => !toRemove.has(pt));
      this.particles.push(...toAdd);
    }
  }

  private pushEvent(forward: boolean): void {
    this.events.push({ t: this.stats.time, forward });
    if (this.events.length > 40) this.events.shift();
  }

  /** Weak velocity-rescaling thermostat: drifts kinetic energy toward target T. */
  private thermostat(dt: number, T: number): void {
    if (!this.particles.length) return;
    let sum = 0;
    for (const pt of this.particles) sum += pt.vx * pt.vx + pt.vy * pt.vy;
    const meanV2 = sum / this.particles.length;
    const targetV2 = SPEED_K * SPEED_K * Math.max(T, 1) * 1.25;
    const ratio = Math.sqrt(targetV2 / Math.max(meanV2, 1));
    // weak coupling so exothermic bursts visibly heat before relaxing
    const k = clamp(1 + (ratio - 1) * Math.min(1, dt * 2.2), 0.9, 1.1);
    for (const pt of this.particles) {
      pt.vx *= k;
      pt.vy *= k;
    }
  }

  /** Heat/cool drive with fake latent-heat plateaus near melt/boil points. */
  private stepPhaseTemperature(dt: number): void {
    const rate = this.params.heatRate;
    if (Math.abs(rate) < 0.01) return;
    let dT = rate * 55 * dt;
    const nearMelt = Math.abs(this.phaseT - MELT_T) < 14;
    const nearBoil = Math.abs(this.phaseT - BOIL_T) < 18;
    if (nearMelt || nearBoil) dT *= 0.18; // energy goes into changing arrangement, not temperature
    this.phaseT = clamp(this.phaseT + dT, 15, 900);
    if (rate > 0) this.stats.energyAdded += rate * 55 * dt;
  }

  private updateTrails(): void {
    if (!this.params.trails || this.particles.length > 300) {
      if (this.particles.length && this.particles[0].trail.length) {
        for (const pt of this.particles) pt.trail.length = 0;
      }
      return;
    }
    for (const pt of this.particles) {
      pt.trail.push(pt.x, pt.y);
      if (pt.trail.length > TRAIL_LEN * 2) pt.trail.splice(0, 2);
    }
  }

  /** Count neighbors within a radius for phase classification / bond view. */
  neighborCounts(radius = 26): number[] {
    this.buildGrid();
    const counts = new Array<number>(this.particles.length).fill(0);
    const r2 = radius * radius;
    const idx = new Map<Particle, number>();
    this.particles.forEach((pt, i) => idx.set(pt, i));
    this.forEachPair(radius, (a, b) => {
      const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
      if (d2 < r2) {
        counts[idx.get(a)!] += 1;
        counts[idx.get(b)!] += 1;
      }
    });
    return counts;
  }

  private finishStats(dt: number): void {
    const s = this.stats;
    let a = 0;
    let b = 0;
    let c = 0;
    let v2 = 0;
    for (const pt of this.particles) {
      if (pt.kind === 'A') a += 1;
      else if (pt.kind === 'B') b += 1;
      else if (pt.kind === 'C') c += 1;
      v2 += pt.vx * pt.vx + pt.vy * pt.vy;
    }
    s.countA = a;
    s.countB = b;
    s.countC = c;
    s.countTotal = this.particles.length;
    const meanV2 = this.particles.length ? v2 / this.particles.length : 0;
    s.kineticEnergy = meanV2 / 2;
    s.temperature = this.particles.length ? meanV2 / (SPEED_K * SPEED_K * 1.25) : this.targetTemp();
    const maxC = c + Math.min(a, b);
    s.yieldPct = maxC > 0 ? (c / maxC) * 100 : 0;

    // pressure from wall impulses, smoothed
    if (this.rateWindow >= 0.5) {
      const maxX = this.mode === 'gas' ? this.pistonX : WORLD_W;
      const perimeter = 2 * (maxX + WORLD_H);
      const raw = (this.wallImpulse / this.rateWindow / perimeter) * 100;
      this.smoothedPressure += (raw - this.smoothedPressure) * 0.5;
      s.collisionRate = this.collisionCount / this.rateWindow;
      s.reactionRate = this.reactionCount / this.rateWindow;
      this.collisionCount = 0;
      this.reactionCount = 0;
      this.wallImpulse = 0;
      this.rateWindow = 0;
    }
    s.pressure = this.smoothedPressure;

    if (this.mode === 'gas') {
      const n = Math.max(this.particles.length, 1);
      const vol = this.pistonX / WORLD_W;
      s.pvOverNT = (s.pressure * vol) / ((n / 100) * Math.max(s.temperature / 300, 0.01));
    }

    if (this.mode === 'phase') {
      const T = this.phaseT;
      if (Math.abs(T - MELT_T) < 14) s.phase = 'melting';
      else if (Math.abs(T - BOIL_T) < 18) s.phase = 'boiling';
      else if (T < MELT_T) s.phase = 'solid';
      else if (T < BOIL_T) s.phase = 'liquid';
      else s.phase = 'gas';
    } else {
      s.phase = '—';
    }
    void dt;
  }

  /** Sample a probe region (radius in world px). */
  sampleProbe(probe: Probe, radius = 60): ProbeSample {
    const r2 = radius * radius;
    let count = 0;
    let speed = 0;
    let collisions = 0;
    for (const pt of this.particles) {
      const d2 = (pt.x - probe.x) ** 2 + (pt.y - probe.y) ** 2;
      if (d2 < r2) {
        count += 1;
        speed += Math.hypot(pt.vx, pt.vy);
        if (pt.collided > 0) collisions += 1;
      }
    }
    const avgSpeed = count ? speed / count : 0;
    return {
      count,
      avgSpeed,
      localTemp: (avgSpeed * avgSpeed) / (SPEED_K * SPEED_K * 1.25),
      collisionRate: collisions * 3,
      ph: this.mode === 'titration' ? this.titration.ph : 7,
    };
  }
}
