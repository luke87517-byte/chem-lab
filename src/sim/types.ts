// Shared types for the ChemLab simulation engine and UI.
// ChemLab is a SimLab module: an educational, abstracted chemistry sandbox.
// All quantities are in arbitrary "lab units" — plausible, not research-grade.

export type ExperimentMode =
  | 'motion' // molecular dynamics sandbox
  | 'kinetics' // A + B -> C reaction kinetics
  | 'energy' // energy landscape / activation barrier
  | 'equilibrium' // A + B <=> C dynamic equilibrium
  | 'gas' // gas law chamber with piston
  | 'phase' // solid / liquid / gas phase changes
  | 'titration' // conceptual pH / titration
  | 'bonds'; // bond builder / molecule viewer

export type ViewMode =
  | 'particles' // molecule motion
  | 'bonds' // bond / cluster view
  | 'energy' // collision energy coloring
  | 'concentration' // concentration heatmap
  | 'landscape' // energy landscape diagram
  | 'temperature' // temperature map
  | 'pressure' // pressure map
  | 'phase' // phase-state coloring
  | 'ph' // titration beaker + curve
  | 'structure'; // bond builder structure view

export type Quality = 'low' | 'medium' | 'high';

export type MolKind = 'A' | 'B' | 'C' | 'CAT' | 'INERT';

export type Tool = 'select' | 'probe' | 'bond' | 'erase';

export type ElementId = 'H' | 'C' | 'O' | 'N' | 'Na' | 'Cl';

export interface SimParams {
  temperature: number; // lab kelvin, 20..1000
  targetCount: number; // particle count for motion/gas/phase
  concA: number; // starting particle count of species A
  concB: number;
  activationEnergy: number; // 0..100 lab kJ
  deltaE: number; // product minus reactant energy; negative = exothermic
  catalyst: number; // 0..1 catalyst strength
  reactionProb: number; // 0..1 steric factor on qualifying collisions
  reversible: boolean;
  keq: number; // equilibrium bias, 0.1..10 (higher favors product C)
  attraction: number; // 0..1 pairwise attraction
  repulsion: number; // 0..1 soft-core repulsion strength
  bondStrength: number; // 0..1 cluster/lattice stiffness (phase mode)
  brownian: boolean;
  trails: boolean;
  heatRate: number; // -1..1 heating/cooling drive (phase mode)
  volume: number; // 0.35..1 piston position fraction (gas mode)
  acidStrength: number; // 0..1 (1 = strong acid)
  baseStrength: number; // 0..1 (1 = strong base)
  initialVolume: number; // mL of analyte in the beaker
  dropSize: number; // mL per titrant drop
  titrantIsAcid: boolean; // false: adding base to acid (default)
  simSpeed: number; // 0.1..3 time dilation
  quality: Quality;
}

export interface SimStats {
  time: number; // simulated seconds
  steps: number;
  fps: number;
  temperature: number; // measured from mean kinetic energy
  pressure: number; // measured from wall impulses
  countA: number;
  countB: number;
  countC: number;
  countTotal: number;
  collisionRate: number; // collisions / s
  reactionRate: number; // reactions / s
  yieldPct: number; // C / max possible C
  kineticEnergy: number; // mean KE, lab units
  ph: number;
  phase: string; // 'solid' | 'melting' | 'liquid' | 'boiling' | 'gas' | '—'
  energyAdded: number; // cumulative heat input (phase mode)
  pvOverNT: number; // gas mode consistency readout
}

export interface Probe {
  id: string;
  x: number; // world coords
  y: number;
}

export interface ProbeSample {
  count: number;
  avgSpeed: number;
  localTemp: number;
  collisionRate: number;
  ph: number;
}

export interface ReactionEvent {
  t: number; // stats.time when it happened
  forward: boolean;
}

export const MODE_VIEWS: Record<ExperimentMode, ViewMode[]> = {
  motion: ['particles', 'bonds', 'energy', 'temperature'],
  kinetics: ['particles', 'energy', 'concentration', 'landscape'],
  energy: ['landscape', 'particles', 'energy'],
  equilibrium: ['particles', 'concentration', 'energy'],
  gas: ['particles', 'pressure', 'temperature', 'energy'],
  phase: ['phase', 'particles', 'bonds', 'temperature'],
  titration: ['ph'],
  bonds: ['structure'],
};

export const MODE_LABEL: Record<ExperimentMode, string> = {
  motion: 'Molecular Motion',
  kinetics: 'Reaction Kinetics',
  energy: 'Energy Landscape',
  equilibrium: 'Equilibrium',
  gas: 'Gas Chamber',
  phase: 'Phase Change',
  titration: 'pH / Titration',
  bonds: 'Bond Builder',
};

export const VIEW_LABEL: Record<ViewMode, string> = {
  particles: 'Motion',
  bonds: 'Bonds',
  energy: 'Energy',
  concentration: 'Conc. Map',
  landscape: 'Landscape',
  temperature: 'Temp Map',
  pressure: 'Pressure',
  phase: 'Phase',
  ph: 'pH View',
  structure: 'Structure',
};

// World size in lab pixels; rendering scales to the canvas.
export const WORLD_W = 960;
export const WORLD_H = 600;

let uidCounter = 0;
export function uid(prefix = 'id'): string {
  uidCounter += 1;
  return `${prefix}-${uidCounter}`;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function defaultParams(): SimParams {
  return {
    temperature: 300,
    targetCount: 180,
    concA: 70,
    concB: 70,
    activationEnergy: 35,
    deltaE: -20,
    catalyst: 0,
    reactionProb: 0.75,
    reversible: false,
    keq: 1,
    attraction: 0.15,
    repulsion: 0.5,
    bondStrength: 0.5,
    brownian: false,
    trails: false,
    heatRate: 0,
    volume: 1,
    acidStrength: 1,
    baseStrength: 1,
    initialVolume: 40,
    dropSize: 1,
    titrantIsAcid: false,
    simSpeed: 1,
    quality: 'medium',
  };
}

export const QUALITY_MAX_PARTICLES: Record<Quality, number> = {
  low: 120,
  medium: 260,
  high: 420,
};
