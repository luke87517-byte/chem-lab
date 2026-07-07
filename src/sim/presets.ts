// Preset experiments: each one configures a mode, a view, and parameter
// overrides that make the physics read clearly on screen.

import { defaultParams, type ExperimentMode, type SimParams, type ViewMode } from './types';

export interface Preset {
  id: string;
  label: string;
  mode: ExperimentMode;
  view: ViewMode;
  blurb: string; // one-line setup summary for the explanation panel
  overrides: Partial<SimParams>;
}

export const PRESETS: Preset[] = [
  {
    id: 'molecular-motion',
    label: 'Molecular Motion',
    mode: 'motion',
    view: 'particles',
    blurb: 'A thermal bath of abstract molecules bouncing, colliding and drifting.',
    overrides: { temperature: 320, targetCount: 200, attraction: 0.12, trails: true, brownian: false },
  },
  {
    id: 'reaction-rate',
    label: 'Reaction Rate',
    mode: 'kinetics',
    view: 'particles',
    blurb: 'A + B → C. Watch how temperature and concentration change the rate.',
    overrides: { temperature: 340, concA: 80, concB: 80, activationEnergy: 38, catalyst: 0, reversible: false, deltaE: -18 },
  },
  {
    id: 'catalyst-pathway',
    label: 'Catalyst Pathway',
    mode: 'kinetics',
    view: 'particles',
    blurb: 'Same reaction, but catalyst sites lower the activation barrier.',
    overrides: { temperature: 300, concA: 80, concB: 80, activationEnergy: 55, catalyst: 0.8, reversible: false, deltaE: -18 },
  },
  {
    id: 'dynamic-equilibrium',
    label: 'Dynamic Equilibrium',
    mode: 'equilibrium',
    view: 'concentration',
    blurb: 'A + B ⇌ C runs both ways until forward and reverse rates balance.',
    overrides: { temperature: 380, concA: 90, concB: 90, activationEnergy: 26, keq: 1.6, reversible: true, deltaE: -10 },
  },
  {
    id: 'gas-law',
    label: 'Gas Law Chamber',
    mode: 'gas',
    view: 'particles',
    blurb: 'An ideal-gas chamber with a piston: squeeze the volume, watch pressure climb.',
    overrides: { temperature: 320, targetCount: 160, volume: 0.85, attraction: 0, brownian: false },
  },
  {
    id: 'phase-change',
    label: 'Phase Change',
    mode: 'phase',
    view: 'phase',
    blurb: 'Heat a cold crystal through melting and boiling.',
    overrides: { temperature: 60, targetCount: 170, attraction: 0.75, bondStrength: 0.8, heatRate: 0.45 },
  },
  {
    id: 'titration',
    label: 'pH Titration Curve',
    mode: 'titration',
    view: 'ph',
    blurb: 'Drip abstract Base into abstract Acid and trace the pH curve.',
    overrides: { acidStrength: 1, baseStrength: 1, initialVolume: 40, dropSize: 1, titrantIsAcid: false },
  },
  {
    id: 'energy-barrier',
    label: 'Energy Barrier',
    mode: 'energy',
    view: 'landscape',
    blurb: 'Reactants must climb an activation barrier to become products.',
    overrides: { temperature: 330, concA: 70, concB: 70, activationEnergy: 48, catalyst: 0, deltaE: -22 },
  },
  {
    id: 'exothermic',
    label: 'Exothermic Reaction',
    mode: 'energy',
    view: 'landscape',
    blurb: 'Products sit below reactants — each reaction releases kinetic energy.',
    overrides: { temperature: 300, concA: 85, concB: 85, activationEnergy: 34, deltaE: -45, catalyst: 0.2 },
  },
  {
    id: 'endothermic',
    label: 'Endothermic Reaction',
    mode: 'energy',
    view: 'landscape',
    blurb: 'Products sit above reactants — reactions absorb kinetic energy.',
    overrides: { temperature: 460, concA: 85, concB: 85, activationEnergy: 40, deltaE: 32, catalyst: 0.2 },
  },
  {
    id: 'bond-builder',
    label: 'Bond Builder',
    mode: 'bonds',
    view: 'structure',
    blurb: 'Place atoms, draw bonds, and read rough molecular properties.',
    overrides: {},
  },
  {
    id: 'crystal',
    label: 'Crystal Formation',
    mode: 'phase',
    view: 'bonds',
    blurb: 'Cool a hot fluid until it locks into an ordered cluster.',
    overrides: { temperature: 520, targetCount: 150, attraction: 0.9, bondStrength: 0.95, heatRate: -0.4 },
  },
];

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

export function presetParams(preset: Preset): SimParams {
  return { ...defaultParams(), ...preset.overrides };
}
