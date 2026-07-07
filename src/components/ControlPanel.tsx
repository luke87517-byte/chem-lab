// Right sidebar: view modes, parameter sliders (context-sensitive per mode),
// live graphs, probe cards, Le Chatelier actions, and the explanation panel.

import { useEffect, useRef } from 'react';
import { drawLineChart, drawXYChart, type Series } from '../render/charts';
import type { MoleculeProps } from '../sim/molecule';
import type { TitrationPoint } from '../sim/titration';
import {
  MODE_VIEWS,
  VIEW_LABEL,
  type ExperimentMode,
  type Probe,
  type Quality,
  type SimParams,
  type ViewMode,
} from '../sim/types';

export interface ProbeHistory {
  probe: Probe;
  count: number[];
  temp: number[];
  collisions: number[];
  latest: { count: number; localTemp: number; avgSpeed: number; collisionRate: number };
}

interface Histories {
  concA: number[];
  concB: number[];
  concC: number[];
  rate: number[];
  collisions: number[];
  temp: number[];
  pressure: number[];
  heating: { x: number; y: number }[]; // energy added vs temperature
  titration: TitrationPoint[];
  equivalenceV: number;
}

interface Props {
  mode: ExperimentMode;
  view: ViewMode;
  onView: (v: ViewMode) => void;
  params: SimParams;
  onParams: (patch: Partial<SimParams>) => void;
  histories: Histories;
  probeHistories: ProbeHistory[];
  explanation: string[];
  molProps: MoleculeProps | null;
  onEquilibriumAction: (action: 'addA' | 'addB' | 'removeC') => void;
  onTitrationAction: (action: 'drop' | 'drops5' | 'auto' | 'restart') => void;
  autoDrip: boolean;
  onClearMolecule: () => void;
}

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  fmt?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const { label, value, min, max, step = 1, fmt, onChange } = props;
  return (
    <label className="slider">
      <span className="slider-head">
        <span>{label}</span>
        <span className="slider-value">{fmt ? fmt(value) : value.toFixed(step < 1 ? 2 : 0)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Toggle(props: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className={`toggle${props.on ? ' on' : ''}`} onClick={() => props.onChange(!props.on)}>
      <span className="toggle-pill" />
      {props.label}
    </button>
  );
}

function Chart({ series, min, max, tall }: { series: Series[]; min?: number; max?: number; tall?: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) drawLineChart(ref.current, series, { min, max, fill: series.length === 1 });
  });
  return <canvas ref={ref} className={`probe-chart${tall ? ' tall' : ''}`} />;
}

function XYChart({ points, color, yMin, yMax, guideX }: { points: { x: number; y: number }[]; color: string; yMin: number; yMax: number; guideX?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) drawXYChart(ref.current, points, color, yMin, yMax, guideX);
  });
  return <canvas ref={ref} className="probe-chart tall" />;
}

export function ControlPanel(p: Props) {
  const { mode, params } = p;
  const reactive = mode === 'kinetics' || mode === 'energy' || mode === 'equilibrium';
  const particleMode = mode !== 'titration' && mode !== 'bonds';
  const views = MODE_VIEWS[mode];

  return (
    <div className="panel side-panel">
      {views.length > 1 && (
        <section>
          <div className="panel-label">View Mode</div>
          <div className="mode-grid">
            {views.map((v) => (
              <button key={v} className={`mode-btn${p.view === v ? ' active' : ''}`} onClick={() => p.onView(v)}>
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="panel-label">Parameters</div>
        {particleMode && mode !== 'phase' && (
          <Slider label="Temperature" value={params.temperature} min={20} max={900} fmt={(v) => `${v.toFixed(0)} K`} onChange={(v) => p.onParams({ temperature: v })} />
        )}
        {mode === 'phase' && (
          <>
            <Slider label="Temperature (set)" value={params.temperature} min={20} max={800} fmt={(v) => `${v.toFixed(0)} K`} onChange={(v) => p.onParams({ temperature: v })} />
            <Slider label="Heating ↔ Cooling" value={params.heatRate} min={-1} max={1} step={0.05} fmt={(v) => (v > 0.02 ? `heat ${(v * 100).toFixed(0)}%` : v < -0.02 ? `cool ${(-v * 100).toFixed(0)}%` : 'off')} onChange={(v) => p.onParams({ heatRate: v })} />
            <Slider label="Bond Strength" value={params.bondStrength} min={0} max={1} step={0.05} onChange={(v) => p.onParams({ bondStrength: v })} />
          </>
        )}
        {(mode === 'motion' || mode === 'gas' || mode === 'phase') && (
          <Slider label="Particle Count" value={params.targetCount} min={20} max={420} fmt={(v) => v.toFixed(0)} onChange={(v) => p.onParams({ targetCount: v })} />
        )}
        {mode === 'gas' && <Slider label="Volume (piston)" value={params.volume} min={0.3} max={1} step={0.01} fmt={(v) => `${(v * 100).toFixed(0)}%`} onChange={(v) => p.onParams({ volume: v })} />}
        {reactive && (
          <>
            <Slider label="Concentration A" value={params.concA} min={0} max={150} fmt={(v) => v.toFixed(0)} onChange={(v) => p.onParams({ concA: v })} />
            <Slider label="Concentration B" value={params.concB} min={0} max={150} fmt={(v) => v.toFixed(0)} onChange={(v) => p.onParams({ concB: v })} />
            <Slider label="Activation Energy" value={params.activationEnergy} min={2} max={100} fmt={(v) => `${v.toFixed(0)} kJ`} onChange={(v) => p.onParams({ activationEnergy: v })} />
            <Slider label="Catalyst Strength" value={params.catalyst} min={0} max={1} step={0.05} fmt={(v) => `${(v * 100).toFixed(0)}%`} onChange={(v) => p.onParams({ catalyst: v })} />
            <Slider label="Reaction Probability" value={params.reactionProb} min={0.05} max={1} step={0.05} onChange={(v) => p.onParams({ reactionProb: v })} />
            <Slider label="ΔE (− exo · + endo)" value={params.deltaE} min={-60} max={60} fmt={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)} kJ`} onChange={(v) => p.onParams({ deltaE: v })} />
            {mode === 'equilibrium' && (
              <Slider label="Equilibrium Constant" value={params.keq} min={0.1} max={10} step={0.1} fmt={(v) => `Keq ${v.toFixed(1)}`} onChange={(v) => p.onParams({ keq: v })} />
            )}
          </>
        )}
        {(mode === 'motion' || mode === 'phase') && (
          <>
            <Slider label="Attraction" value={params.attraction} min={0} max={1} step={0.05} onChange={(v) => p.onParams({ attraction: v })} />
            <Slider label="Repulsion" value={params.repulsion} min={0} max={1} step={0.05} onChange={(v) => p.onParams({ repulsion: v })} />
          </>
        )}
        {mode === 'titration' && (
          <>
            <Slider label="Acid Strength" value={params.acidStrength} min={0.1} max={1} step={0.05} fmt={(v) => (v > 0.85 ? 'strong' : v > 0.5 ? 'moderate' : 'weak')} onChange={(v) => p.onParams({ acidStrength: v })} />
            <Slider label="Base Strength" value={params.baseStrength} min={0.1} max={1} step={0.05} fmt={(v) => (v > 0.85 ? 'strong' : v > 0.5 ? 'moderate' : 'weak')} onChange={(v) => p.onParams({ baseStrength: v })} />
            <Slider label="Initial Volume" value={params.initialVolume} min={10} max={80} fmt={(v) => `${v.toFixed(0)} mL`} onChange={(v) => p.onParams({ initialVolume: v })} />
            <Slider label="Drop Size" value={params.dropSize} min={0.2} max={3} step={0.1} fmt={(v) => `${v.toFixed(1)} mL`} onChange={(v) => p.onParams({ dropSize: v })} />
            <div className="toggle-row">
              <Toggle label={params.titrantIsAcid ? 'Acid → Base' : 'Base → Acid'} on={params.titrantIsAcid} onChange={(v) => p.onParams({ titrantIsAcid: v })} />
            </div>
            <div className="action-row">
              <button className="action-btn" onClick={() => p.onTitrationAction('drop')}>+1 drop</button>
              <button className="action-btn" onClick={() => p.onTitrationAction('drops5')}>+5</button>
              <button className={`action-btn${p.autoDrip ? ' hot' : ''}`} onClick={() => p.onTitrationAction('auto')}>
                {p.autoDrip ? '■ stop' : '▶ auto'}
              </button>
              <button className="action-btn" onClick={() => p.onTitrationAction('restart')}>restart</button>
            </div>
          </>
        )}
        {mode === 'bonds' && (
          <div className="action-row">
            <button className="action-btn" onClick={p.onClearMolecule}>clear structure</button>
          </div>
        )}
        {particleMode && (
          <>
            <Slider label="Simulation Speed" value={params.simSpeed} min={0.1} max={3} step={0.1} fmt={(v) => `${v.toFixed(1)}×`} onChange={(v) => p.onParams({ simSpeed: v })} />
            <div className="toggle-row">
              <Toggle label="Trails" on={params.trails} onChange={(v) => p.onParams({ trails: v })} />
              <Toggle label="Brownian" on={params.brownian} onChange={(v) => p.onParams({ brownian: v })} />
            </div>
          </>
        )}
        <div className="panel-label" style={{ marginTop: 10 }}>Quality</div>
        <div className="quality-row">
          {(['low', 'medium', 'high'] as Quality[]).map((q) => (
            <button key={q} className={`mode-btn${params.quality === q ? ' active' : ''}`} onClick={() => p.onParams({ quality: q })}>
              {q}
            </button>
          ))}
        </div>
      </section>

      {mode === 'equilibrium' && (
        <section>
          <div className="panel-label">Le Chatelier Actions</div>
          <div className="action-row">
            <button className="action-btn" onClick={() => p.onEquilibriumAction('addA')}>+20 A</button>
            <button className="action-btn" onClick={() => p.onEquilibriumAction('addB')}>+20 B</button>
            <button className="action-btn" onClick={() => p.onEquilibriumAction('removeC')}>−C product</button>
          </div>
        </section>
      )}

      {reactive && (
        <section>
          <div className="panel-label">Concentration / Time</div>
          <Chart
            tall
            series={[
              { data: p.histories.concA, color: '#53e0ff', label: '[A]' },
              { data: p.histories.concB, color: '#ff5ad0', label: '[B]' },
              { data: p.histories.concC, color: '#6dffb8', label: '[C]' },
            ]}
            min={0}
          />
          <div className="panel-label" style={{ marginTop: 8 }}>Reaction Rate · Collisions</div>
          <Chart
            series={[
              { data: p.histories.rate, color: '#ffd278', label: 'rxn/s' },
              { data: p.histories.collisions, color: '#a06bff', label: 'coll/s ÷10' },
            ]}
            min={0}
          />
        </section>
      )}

      {mode === 'gas' && (
        <section>
          <div className="panel-label">Pressure / Time</div>
          <Chart tall series={[{ data: p.histories.pressure, color: '#53e0ff', label: 'P' }]} min={0} />
        </section>
      )}

      {mode === 'phase' && p.histories.heating.length > 1 && (
        <section>
          <div className="panel-label">Heating Curve (energy → temp)</div>
          <XYChart points={p.histories.heating} color="#ff9a3c" yMin={0} yMax={800} />
        </section>
      )}

      {mode === 'titration' && (
        <section>
          <div className="panel-label">Titration Curve</div>
          <XYChart
            points={p.histories.titration.map((t) => ({ x: t.v, y: t.ph }))}
            color="#53e0ff"
            yMin={0}
            yMax={14}
            guideX={p.histories.equivalenceV}
          />
        </section>
      )}

      {particleMode && (
        <section>
          <div className="panel-label">Temperature / Time</div>
          <Chart series={[{ data: p.histories.temp, color: '#ff9a3c', label: 'T (K)' }]} min={0} />
        </section>
      )}

      {mode === 'bonds' && p.molProps && (
        <section>
          <div className="panel-label">Molecule Readout</div>
          <div className="mol-props">
            <div><span>Formula</span><b>{p.molProps.formula}</b></div>
            <div><span>Atoms</span><b>{p.molProps.atomCount}</b></div>
            <div><span>Bonds</span><b>{p.molProps.bondCount}</b></div>
            <div><span>Mass</span><b>{p.molProps.mass.toFixed(1)} u</b></div>
            <div><span>Polarity</span><b>{p.molProps.polarity}</b></div>
            <div><span>Stability</span><b>{(p.molProps.stability * 100).toFixed(0)}%</b></div>
          </div>
        </section>
      )}

      {p.probeHistories.length > 0 && (
        <section>
          <div className="panel-label">Probes</div>
          {p.probeHistories.map((ph, i) => (
            <div className="probe-card" key={ph.probe.id}>
              <div className="probe-head">
                <span className="probe-name">PROBE {i + 1}</span>
                <span className="probe-vel">{ph.latest.count} mol · {ph.latest.localTemp.toFixed(0)} K</span>
              </div>
              <Chart
                series={[
                  { data: ph.count, color: '#6dffb8', label: 'n' },
                  { data: ph.temp, color: '#ff9a3c', label: 'T' },
                ]}
                min={0}
              />
              <div className="probe-grid">
                <span>speed {ph.latest.avgSpeed.toFixed(0)}</span>
                <span>coll/s {ph.latest.collisionRate.toFixed(0)}</span>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="explain">
        <div className="panel-label">What’s Happening?</div>
        {p.explanation.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
        {mode === 'equilibrium' && (
          <p className="explain-note">
            Le Chatelier: adding A or B pushes the balance toward more C; removing C pulls the reaction forward to replace it.
          </p>
        )}
      </section>
    </div>
  );
}
