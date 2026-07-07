// Bond builder model: a small educational set of atoms, visual bonds, and
// rough derived properties. Purely structural/conceptual — no synthesis
// pathways, no reactivity claims.

import { uid, clamp, WORLD_W, WORLD_H, type ElementId } from './types';

export interface AtomSpec {
  el: ElementId;
  label: string;
  mass: number;
  valence: number;
  radius: number;
  color: string;
  en: number; // Pauling-ish electronegativity for polarity estimates
}

export const ELEMENTS: Record<ElementId, AtomSpec> = {
  H: { el: 'H', label: 'Hydrogen', mass: 1.008, valence: 1, radius: 11, color: '#d7e4f5', en: 2.2 },
  C: { el: 'C', label: 'Carbon', mass: 12.011, valence: 4, radius: 16, color: '#53e0ff', en: 2.55 },
  O: { el: 'O', label: 'Oxygen', mass: 15.999, valence: 2, radius: 15, color: '#ff5ad0', en: 3.44 },
  N: { el: 'N', label: 'Nitrogen', mass: 14.007, valence: 3, radius: 15, color: '#a06bff', en: 3.04 },
  Na: { el: 'Na', label: 'Sodium', mass: 22.99, valence: 1, radius: 18, color: '#ff9a3c', en: 0.93 },
  Cl: { el: 'Cl', label: 'Chlorine', mass: 35.45, valence: 1, radius: 17, color: '#6dffb8', en: 3.16 },
};

export interface BuilderAtom {
  id: string;
  el: ElementId;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface BuilderBond {
  id: string;
  a: string; // atom ids
  b: string;
  order: 1 | 2;
}

export interface MoleculeProps {
  atomCount: number;
  bondCount: number;
  mass: number;
  polarity: 'nonpolar' | 'low' | 'moderate' | 'high' | 'ionic-like';
  polarityScore: number; // max EN difference across bonds
  stability: number; // 0..1 fraction of satisfied valence
  formula: string;
}

export class MoleculeBuilder {
  atoms: BuilderAtom[] = [];
  bonds: BuilderBond[] = [];
  relax = true;

  clear(): void {
    this.atoms = [];
    this.bonds = [];
  }

  addAtom(el: ElementId, x: number, y: number): BuilderAtom {
    const a: BuilderAtom = { id: uid('atom'), el, x, y, vx: 0, vy: 0 };
    this.atoms.push(a);
    return a;
  }

  removeAtom(id: string): void {
    this.atoms = this.atoms.filter((a) => a.id !== id);
    this.bonds = this.bonds.filter((b) => b.a !== id && b.b !== id);
  }

  atomAt(x: number, y: number): BuilderAtom | null {
    for (let i = this.atoms.length - 1; i >= 0; i--) {
      const a = this.atoms[i];
      const r = ELEMENTS[a.el].radius + 6;
      if ((a.x - x) ** 2 + (a.y - y) ** 2 <= r * r) return a;
    }
    return null;
  }

  bondAt(x: number, y: number): BuilderBond | null {
    for (const b of this.bonds) {
      const pa = this.atoms.find((a) => a.id === b.a);
      const pb = this.atoms.find((a) => a.id === b.b);
      if (!pa || !pb) continue;
      // distance from point to segment
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const len2 = dx * dx + dy * dy || 1;
      const t = clamp(((x - pa.x) * dx + (y - pa.y) * dy) / len2, 0, 1);
      const px = pa.x + dx * t;
      const py = pa.y + dy * t;
      if ((px - x) ** 2 + (py - y) ** 2 < 64) return b;
    }
    return null;
  }

  bondBetween(a: string, b: string): BuilderBond | null {
    return this.bonds.find((bd) => (bd.a === a && bd.b === b) || (bd.a === b && bd.b === a)) ?? null;
  }

  /** Cycle bond between two atoms: none -> single -> double -> none. */
  cycleBond(a: string, b: string): void {
    if (a === b) return;
    const existing = this.bondBetween(a, b);
    if (!existing) {
      this.bonds.push({ id: uid('bond'), a, b, order: 1 });
    } else if (existing.order === 1) {
      existing.order = 2;
    } else {
      this.bonds = this.bonds.filter((bd) => bd.id !== existing.id);
    }
  }

  removeBond(id: string): void {
    this.bonds = this.bonds.filter((b) => b.id !== id);
  }

  usedValence(atomId: string): number {
    let v = 0;
    for (const b of this.bonds) if (b.a === atomId || b.b === atomId) v += b.order;
    return v;
  }

  properties(): MoleculeProps {
    let mass = 0;
    const counts = new Map<ElementId, number>();
    for (const a of this.atoms) {
      mass += ELEMENTS[a.el].mass;
      counts.set(a.el, (counts.get(a.el) ?? 0) + 1);
    }
    let maxDiff = 0;
    for (const b of this.bonds) {
      const ea = this.atoms.find((a) => a.id === b.a);
      const eb = this.atoms.find((a) => a.id === b.b);
      if (!ea || !eb) continue;
      maxDiff = Math.max(maxDiff, Math.abs(ELEMENTS[ea.el].en - ELEMENTS[eb.el].en));
    }
    let satisfied = 0;
    for (const a of this.atoms) {
      const used = this.usedValence(a.id);
      const want = ELEMENTS[a.el].valence;
      if (used === want) satisfied += 1;
      else if (used > 0 && used < want) satisfied += 0.4;
    }
    const stability = this.atoms.length ? satisfied / this.atoms.length : 0;
    let polarity: MoleculeProps['polarity'] = 'nonpolar';
    if (maxDiff > 1.8) polarity = 'ionic-like';
    else if (maxDiff > 1.0) polarity = 'high';
    else if (maxDiff > 0.5) polarity = 'moderate';
    else if (maxDiff > 0.25) polarity = 'low';
    // Hill-ish formula ordering: C, H, then alphabetical
    const order: ElementId[] = ['C', 'H', 'Cl', 'N', 'Na', 'O'];
    const formula = order
      .filter((el) => counts.has(el))
      .map((el) => `${el}${(counts.get(el) ?? 0) > 1 ? counts.get(el) : ''}`)
      .join('');
    return {
      atomCount: this.atoms.length,
      bondCount: this.bonds.length,
      mass,
      polarity,
      polarityScore: maxDiff,
      stability,
      formula: formula || '—',
    };
  }

  /** Gentle spring relaxation so structures settle into readable shapes. */
  step(dt: number, pinnedId: string | null): void {
    if (!this.relax || this.atoms.length < 2) return;
    const restLen = 62;
    for (const b of this.bonds) {
      const pa = this.atoms.find((a) => a.id === b.a);
      const pb = this.atoms.find((a) => a.id === b.b);
      if (!pa || !pb) continue;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const d = Math.hypot(dx, dy) || 1;
      const target = restLen - (b.order - 1) * 8;
      const f = (d - target) * 14;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      pa.vx += fx * dt;
      pa.vy += fy * dt;
      pb.vx -= fx * dt;
      pb.vy -= fy * dt;
    }
    // soft repulsion between all atoms
    for (let i = 0; i < this.atoms.length; i++) {
      for (let j = i + 1; j < this.atoms.length; j++) {
        const pa = this.atoms[i];
        const pb = this.atoms[j];
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 140 * 140 || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const f = 5200 / d2;
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        pa.vx -= fx * dt;
        pa.vy -= fy * dt;
        pb.vx += fx * dt;
        pb.vy += fy * dt;
      }
    }
    for (const a of this.atoms) {
      if (a.id === pinnedId) {
        a.vx = 0;
        a.vy = 0;
        continue;
      }
      a.vx *= 0.86;
      a.vy *= 0.86;
      a.x = clamp(a.x + a.vx * dt, 30, WORLD_W - 30);
      a.y = clamp(a.y + a.vy * dt, 30, WORLD_H - 30);
    }
  }
}
