# ChemLab — Molecular Simulation Sandbox

ChemLab is a futuristic, browser-based **chemistry simulation playground** — one module of the local **SimLab** platform, alongside FieldLab, FlowLab, StressLab, and QuantumLab. It visualizes molecular motion, reaction kinetics, chemical equilibrium, gas laws, phase changes, pH/titration concepts, energy barriers, and simple molecule building — all with abstract, safe, educational models.

> **Disclaimer:** ChemLab is an educational and experimental simulator. It is not a replacement for professional chemistry research, lab safety guidance, medical advice, or industrial chemical validation. It contains **no real-world synthesis procedures** — all species are abstract (A, B, C, "Acid", "Base") and all units are arbitrary "lab units."

## Running locally

```bash
cd chemlab
npm install
npm run dev
```

The app runs on **http://localhost:3011** (pinned with `--strictPort`; ports 3000/3001/3002/3007/3008/3009/3010 are used by other local projects).

- `npm run build` — type-check + production build
- `npm run preview` — serve the production build, also on port 3011

## What's inside

| Layer | Location | Role |
|---|---|---|
| Simulation core | `src/sim/engine.ts` (`ChemEngine`) | Particle dynamics, collisions, reactions, thermostat, pressure, phases, probes |
| Titration model | `src/sim/titration.ts` | Charge-balance pH solver, drop animation, curve recording |
| Molecule builder | `src/sim/molecule.ts` | Atoms, bonds, valence, mass/polarity/stability estimates |
| Presets & narration | `src/sim/presets.ts`, `src/sim/explain.ts` | 12 preset experiments; rule-based "What's happening?" text |
| Rendering | `src/render/` | Canvas renderer (views, overlays, landscape, beaker), charts, theme |
| UI | `src/components/` | `TopBar`, `ModePanel`, `SimulationCanvas`, `ControlPanel`, `StatsBar` |

The theme palette is centralized (`src/render/theme.ts` + CSS variables in `src/styles.css`) and matches the other SimLab modules so they can later live on one platform.

## The chemistry (simplified, honestly)

Everything is deliberately simplified so it is **stable, visual, and conceptually correct in shape** — not numerically accurate.

- **Molecular dynamics (high level):** simulating a substance as many small particles that move under simple rules — velocity, collisions, attraction/repulsion — so bulk behavior (diffusion, clustering, pressure) *emerges* from the particle rules. ChemLab uses a 2D soft-sphere model with a spatial grid, a weak velocity-rescaling thermostat, and optional Brownian kicks.
- **Reaction kinetics:** how fast reactions run. In ChemLab, A and B react to C only when a collision carries enough kinetic energy to cross the activation barrier and a steric-probability dice roll succeeds. Rate therefore rises with temperature (faster collisions), concentration (more collisions), and catalyst strength (lower barrier) — the qualitative content of collision theory / Arrhenius behavior.
- **Activation energy:** the energy hill between reactants and products. Only sufficiently energetic collisions clear it; catalysts provide a lower-barrier pathway without being consumed.
- **Equilibrium:** with A + B ⇌ C both directions run at once. Concentrations stop drifting when forward and reverse rates balance — *dynamic* equilibrium. The Keq slider biases the reverse rate; the Le Chatelier buttons (add A/B, remove C) let you watch the system shift to counter a disturbance.
- **Gas laws:** pressure is measured from actual wall impacts of the simulated particles. Compress the piston or heat the gas and pressure rises; the PV/nT readout stays roughly constant, which is the ideal-gas idea.
- **Phase changes:** at low temperature attraction wins and particles lock into an ordered cluster (solid); with more energy they slide past each other (liquid); with lots of energy they separate completely (gas). Near the melt/boil points the heating curve plateaus — a stand-in for latent heat.
- **pH / titration (conceptual):** abstract "Acid" and "Base" at fixed abstract concentrations. pH is solved from a simplified charge balance (supporting weak↔strong strengths), producing the classic S-shaped titration curve with a sharp jump at the equivalence point and buffered regions for weak analytes. Indicator colors track pH bands. No real reagents, amounts, or procedures.
- **Bond builder:** place H/C/O/N/Na/Cl atoms and draw single/double bonds. Readouts (mass, bond count, polarity from electronegativity gaps, stability from satisfied valence) are rough educational estimates, not computed chemistry.

## Presets

| Preset | Demonstrates |
|---|---|
| Molecular Motion | Thermal motion, collisions, temperature ↔ speed |
| Reaction Rate | Collision-theory kinetics of A + B → C |
| Catalyst Pathway | Same reaction with a lowered barrier at catalyst sites |
| Dynamic Equilibrium | A + B ⇌ C settling into balanced rates |
| Gas Law Chamber | Piston, wall-impact pressure, PV/nT |
| Phase Change | Heating a solid through melting and boiling |
| pH Titration Curve | S-curve, equivalence point, indicator colors |
| Energy Barrier | Reaction-coordinate diagram with live reaction sparks |
| Exothermic Reaction | Products below reactants; energy released as speed |
| Endothermic Reaction | Products above reactants; energy absorbed |
| Bond Builder | Valence, polarity, and stability estimates |
| Crystal Formation | Cooling a fluid until it orders into a lattice |

## Features

- Central canvas with glowing molecules, optional trails, reaction flashes
- View modes: motion, bonds, collision energy, concentration map, energy landscape, temperature map, pressure map, phase state, pH view, structure
- Probe tool: up to 4 sensor regions with live local concentration/temperature/collision graphs
- Live graphs: concentrations over time, reaction rate, collision frequency, pressure, heating curve, titration curve
- Full parameter control: temperature, volume, particle count, concentrations, activation energy, ΔE (exo/endo), catalyst, reaction probability, Keq, attraction/repulsion, bond strength, Brownian motion, sim speed, quality (low/medium/high), pause/step/reset/clear
- Rule-based **"What's happening?"** explanation panel
- Export: canvas screenshot (PNG) and experiment summary (JSON)

## Known limitations

- 2D only; equal particle masses; no long-range electrostatics or quantum effects
- The thermostat and latent-heat plateaus are visual approximations, not thermodynamics
- Reaction energetics use arbitrary units; Keq is a rate bias, not a fitted constant
- Titration assumes fixed abstract concentrations and monoprotic species
- Bond builder does not validate real molecular geometry or 3D shape

## Future upgrades

- Save/load experiment parameter sets and compare-two-experiments mode
- Tutorial walkthrough per preset; reaction network map
- 3D molecule viewer; collision replay; reaction optimizer
- Cinematic SimLab platform intro showing all module cards

## Safety note

ChemLab is conceptual. It provides **no real-world chemical procedures**, no synthesis routes, no hazardous-material information — only abstract particles and public, textbook-level concepts (collision theory, equilibrium, ideal gas behavior, acid/base neutralization) rendered as an interactive visualization.
