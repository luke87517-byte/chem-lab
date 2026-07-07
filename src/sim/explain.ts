// Rule-based "What's happening?" panel text. No AI API — just honest,
// plain-English chemistry narration driven by mode, view, params and stats.

import type { MoleculeProps } from './molecule';
import type { ExperimentMode, SimParams, SimStats, ViewMode } from './types';

export function explain(
  mode: ExperimentMode,
  view: ViewMode,
  params: SimParams,
  stats: SimStats,
  blurb: string,
  molProps: MoleculeProps | null,
  equivalenceV: number,
  vAdded: number,
): string[] {
  const out: string[] = [];
  if (blurb) out.push(blurb);

  const hotWord = params.temperature > 500 ? 'very fast' : params.temperature > 250 ? 'briskly' : 'slowly';

  switch (mode) {
    case 'motion': {
      out.push(
        `At ${Math.round(stats.temperature)} K the molecules move ${hotWord}. Higher temperature means faster particles, more frequent collisions, and harder impacts.`,
      );
      if (params.attraction > 0.4)
        out.push('Attraction is strong, so molecules pull together into transient clusters — the seed of condensation.');
      else if (params.attraction > 0.1)
        out.push('Weak attraction gently biases molecules toward each other without trapping them.');
      if (params.brownian) out.push('Brownian jitter adds random kicks, mimicking bombardment by an invisible solvent.');
      break;
    }
    case 'kinetics':
    case 'energy': {
      out.push(
        `A and B react only when a collision carries enough energy to cross the activation barrier (currently ${params.activationEnergy.toFixed(0)} lab-kJ).`,
      );
      if (params.catalyst > 0.05)
        out.push(
          `The catalyst (strength ${(params.catalyst * 100).toFixed(0)}%) lowers that barrier — especially near the glowing catalyst sites — so more collisions succeed without being consumed itself.`,
        );
      if (params.deltaE < -5)
        out.push('The reaction is exothermic: each successful collision releases energy, so products fly off faster and slightly heat the mixture.');
      else if (params.deltaE > 5)
        out.push('The reaction is endothermic: forming products absorbs kinetic energy, cooling the local mixture.');
      out.push(
        `Right now the reaction runs at ~${stats.reactionRate.toFixed(1)} reactions/s with a yield of ${stats.yieldPct.toFixed(0)}%. Raising temperature or concentration raises the collision rate — and the reaction rate with it.`,
      );
      break;
    }
    case 'equilibrium': {
      out.push('The forward reaction A + B → C and the reverse reaction C → A + B run at the same time.');
      out.push(
        `The system drifts toward dynamic equilibrium: concentrations stop changing when the two rates balance, even though individual molecules keep reacting. Keq = ${params.keq.toFixed(1)} ${params.keq > 1 ? 'favors the product' : params.keq < 1 ? 'favors the reactants' : 'is balanced'}.`,
      );
      out.push(
        'Le Chatelier’s principle: disturb the balance — add reactant, remove product, or change temperature — and the system shifts to partially undo the disturbance.',
      );
      break;
    }
    case 'gas': {
      out.push(
        `Gas particles fly freely and only interact with the walls. Pressure comes from wall impacts: right now ~${stats.pressure.toFixed(1)} lab-kPa.`,
      );
      out.push(
        `As the piston reduces volume (now ${(params.volume * 100).toFixed(0)}%), the same particles hit the walls more often, so pressure rises. Heating them raises impact speed — pressure again rises. PV/nT stays roughly constant, which is the ideal-gas idea.`,
      );
      break;
    }
    case 'phase': {
      const T = Math.round(stats.temperature);
      if (stats.phase === 'solid')
        out.push(`At ${T} K the particles only vibrate around fixed positions in an ordered cluster — a solid.`);
      else if (stats.phase === 'melting')
        out.push('The temperature is stalling near the melting point: added energy is breaking the ordered arrangement instead of raising temperature. That plateau is latent heat.');
      else if (stats.phase === 'liquid')
        out.push(`At ${T} K particles slide past each other while staying loosely together — a liquid.`);
      else if (stats.phase === 'boiling')
        out.push('Near the boiling point, energy goes into fully separating particles rather than heating them — the second plateau on the heating curve.');
      else out.push(`At ${T} K attractions can no longer hold the particles: they fill the container as a gas.`);
      if (params.heatRate > 0.05) out.push('Heating is on — watch the heating curve step through its plateaus.');
      else if (params.heatRate < -0.05) out.push('Cooling is on — as motion slows, attraction wins and an ordered crystal grows.');
      break;
    }
    case 'titration': {
      const past = vAdded > equivalenceV;
      out.push(
        `Abstract ${params.titrantIsAcid ? 'Acid drips into Base' : 'Base drips into Acid'}. Each drop neutralizes some of the analyte, and the pH is ${stats.ph.toFixed(2)}.`,
      );
      if (Math.abs(vAdded - equivalenceV) < equivalenceV * 0.15 && vAdded > 0)
        out.push('You are near the equivalence point — the curve changes sharply here because a tiny amount of titrant swings the balance completely.');
      else if (past) out.push('Past the equivalence point, excess titrant dominates and the curve flattens again.');
      else out.push(`The equivalence point sits near ${equivalenceV.toFixed(0)} mL of titrant for this setup.`);
      if (params.acidStrength < 0.6 && !params.titrantIsAcid)
        out.push('Because the acid is weak, the early curve is buffered: pH climbs gradually until the buffer is consumed.');
      out.push('The indicator color tracks the pH bands — conceptual only, no real reagents.');
      break;
    }
    case 'bonds': {
      if (!molProps || molProps.atomCount === 0) {
        out.push('Pick an element on the left and click the canvas to place atoms. Use the Bond tool and drag between atoms to connect them; drag again for a double bond.');
      } else {
        out.push(
          `Structure ${molProps.formula}: ${molProps.atomCount} atoms, ${molProps.bondCount} bonds, mass ≈ ${molProps.mass.toFixed(1)} u.`,
        );
        out.push(
          `Polarity estimate: ${molProps.polarity} (largest electronegativity gap ${molProps.polarityScore.toFixed(2)}). Stability estimate: ${(molProps.stability * 100).toFixed(0)}% — atoms glow green when their bonding is satisfied.`,
        );
        if (molProps.stability < 0.99)
          out.push('Unsatisfied atoms (amber ring) want more or fewer bonds — try matching each element’s typical bond count.');
      }
      break;
    }
  }

  if (view === 'energy' && mode !== 'bonds')
    out.push('Energy view: color shows kinetic energy — cool blue for slow molecules, hot white-pink for fast ones.');
  if (view === 'temperature') out.push('Temperature map: brighter cells mean faster average local motion.');
  if (view === 'concentration') out.push('Concentration map: cyan-tinted regions are reactant-rich, magenta regions product-rich.');
  if (view === 'landscape')
    out.push('The diagram shows reactants, the transition-state hill, and products. Sparks ride over the barrier each time a reaction actually happens.');

  return out;
}
