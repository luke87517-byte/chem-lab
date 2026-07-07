import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChemEngine } from './sim/engine';
import { explain } from './sim/explain';
import { PRESETS, presetById, presetParams } from './sim/presets';
import {
  MODE_VIEWS,
  defaultParams,
  type ElementId,
  type ExperimentMode,
  type Probe,
  type SimParams,
  type SimStats,
  type Tool,
  type ViewMode,
} from './sim/types';
import { TopBar } from './components/TopBar';
import { ModePanel } from './components/ModePanel';
import { SimulationCanvas, type FrameState } from './components/SimulationCanvas';
import { ControlPanel, type ProbeHistory } from './components/ControlPanel';
import { StatsBar } from './components/StatsBar';

const HISTORY_LEN = 150;

function push(arr: number[], v: number): void {
  arr.push(v);
  if (arr.length > HISTORY_LEN) arr.shift();
}

export default function App() {
  const engineRef = useRef<ChemEngine | null>(null);
  if (!engineRef.current) engineRef.current = new ChemEngine();
  const engine = engineRef.current;

  const initialPreset = useMemo(() => presetById('molecular-motion')!, []);
  const [mode, setMode] = useState<ExperimentMode>(initialPreset.mode);
  const [view, setView] = useState<ViewMode>(initialPreset.view);
  const [params, setParams] = useState<SimParams>(() => presetParams(initialPreset));
  const [running, setRunning] = useState(true);
  const [tool, setTool] = useState<Tool>('select');
  const [element, setElement] = useState<ElementId>('C');
  const [presetId, setPresetId] = useState<string | null>('molecular-motion');
  const [probes, setProbes] = useState<Probe[]>([]);
  const [stats, setStats] = useState<SimStats>({ ...engine.stats });
  const [autoDrip, setAutoDrip] = useState(false);
  const [, forceTick] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const histories = useRef({
    concA: [] as number[],
    concB: [] as number[],
    concC: [] as number[],
    rate: [] as number[],
    collisions: [] as number[],
    temp: [] as number[],
    pressure: [] as number[],
    heating: [] as { x: number; y: number }[],
    titration: engine.titration.curve,
    equivalenceV: engine.titration.equivalenceVolume(),
  });
  const probeHist = useRef<Map<string, ProbeHistory>>(new Map());

  const frame = useRef<FrameState>({
    running: true,
    mode,
    view,
    tool,
    element,
    simSpeed: params.simSpeed,
    pendingSteps: 0,
    probes: [],
  });
  frame.current.running = running;
  frame.current.mode = mode;
  frame.current.view = view;
  frame.current.tool = tool;
  frame.current.element = element;
  frame.current.simSpeed = params.simSpeed;
  frame.current.probes = probes;

  // Bootstrap the engine exactly once with the initial preset.
  const bootstrapped = useRef(false);
  if (!bootstrapped.current) {
    bootstrapped.current = true;
    engine.setParams(params);
    engine.mode = initialPreset.mode;
    engine.reset();
  }

  const clearHistories = useCallback(() => {
    const h = histories.current;
    h.concA.length = 0;
    h.concB.length = 0;
    h.concC.length = 0;
    h.rate.length = 0;
    h.collisions.length = 0;
    h.temp.length = 0;
    h.pressure.length = 0;
    h.heating.length = 0;
    probeHist.current.clear();
    setProbes([]);
  }, []);

  // Keep the engine's params in sync; some changes need live population edits.
  const prevParams = useRef<SimParams>(params);
  useEffect(() => {
    const prev = prevParams.current;
    prevParams.current = params;
    engine.setParams(params);
    if (prev.catalyst !== params.catalyst) engine.syncCatalysts();
    if (prev.quality !== params.quality || prev.targetCount !== params.targetCount) {
      if (mode === 'motion' || mode === 'gas' || mode === 'phase') engine.reset();
    }
    if (mode === 'phase' && prev.temperature !== params.temperature) {
      engine.phaseT = params.temperature; // slider drives the phase thermostat directly
    }
    if ((mode === 'kinetics' || mode === 'energy' || mode === 'equilibrium') && (prev.concA !== params.concA || prev.concB !== params.concB)) {
      // adjust live population toward the sliders without a full reset
      const dA = Math.round(params.concA) - engine.stats.countA;
      const dB = Math.round(params.concB) - engine.stats.countB;
      if (dA > 0) engine.spawn('A', dA);
      else if (dA < 0) engine.removeKind('A', -dA);
      if (dB > 0) engine.spawn('B', dB);
      else if (dB < 0) engine.removeKind('B', -dB);
    }
    if (mode === 'titration' && (prev.acidStrength !== params.acidStrength || prev.baseStrength !== params.baseStrength || prev.initialVolume !== params.initialVolume || prev.titrantIsAcid !== params.titrantIsAcid)) {
      engine.titration.acidStrength = params.acidStrength;
      engine.titration.baseStrength = params.baseStrength;
      engine.titration.initialVolume = params.initialVolume;
      engine.titration.titrantIsAcid = params.titrantIsAcid;
      engine.titration.recompute();
      histories.current.equivalenceV = engine.titration.equivalenceVolume();
    }
  }, [engine, params, mode]);

  // Low-rate UI refresh: stats, histories, probe samples.
  useEffect(() => {
    const t = window.setInterval(() => {
      const s = engine.stats;
      setStats({ ...s });
      const h = histories.current;
      if (frame.current.running) {
        if (mode === 'kinetics' || mode === 'energy' || mode === 'equilibrium') {
          push(h.concA, s.countA);
          push(h.concB, s.countB);
          push(h.concC, s.countC);
          push(h.rate, s.reactionRate);
          push(h.collisions, s.collisionRate / 10);
        }
        if (mode !== 'titration' && mode !== 'bonds') {
          push(h.temp, s.temperature);
          push(h.pressure, s.pressure);
        }
        if (mode === 'phase' && params.heatRate > 0.02) {
          h.heating.push({ x: s.energyAdded, y: engine.phaseT });
          if (h.heating.length > 400) h.heating.shift();
        }
      }
      h.titration = engine.titration.curve;
      setAutoDrip(engine.titration.autoDrip);
      // probes
      for (const probe of frame.current.probes) {
        let ph = probeHist.current.get(probe.id);
        if (!ph) {
          ph = { probe, count: [], temp: [], collisions: [], latest: { count: 0, localTemp: 0, avgSpeed: 0, collisionRate: 0 } };
          probeHist.current.set(probe.id, ph);
        }
        const sample = engine.sampleProbe(probe);
        push(ph.count, sample.count);
        push(ph.temp, sample.localTemp);
        push(ph.collisions, sample.collisionRate);
        ph.latest = sample;
      }
      forceTick((n) => n + 1);
    }, 250);
    return () => window.clearInterval(t);
  }, [engine, mode, params.heatRate]);

  // Debug handle for the console / automated testing.
  useEffect(() => {
    (window as unknown as { chemlab?: ChemEngine }).chemlab = engine;
  }, [engine]);

  const applyPreset = useCallback(
    (id: string) => {
      const preset = presetById(id);
      if (!preset) return;
      const next = presetParams(preset);
      setPresetId(id);
      setMode(preset.mode);
      setView(preset.view);
      setParams(next);
      prevParams.current = next;
      setTool('select');
      clearHistories();
      engine.setParams(next);
      engine.mode = preset.mode;
      engine.reset();
      if (preset.mode === 'titration') engine.titration.autoDrip = true;
      setRunning(true);
    },
    [engine, clearHistories],
  );

  const changeMode = useCallback(
    (m: ExperimentMode) => {
      setMode(m);
      setView(MODE_VIEWS[m][0]);
      setPresetId(null);
      setTool('select');
      const next = { ...defaultParams(), quality: params.quality };
      setParams(next);
      prevParams.current = next;
      clearHistories();
      engine.setParams(next);
      engine.mode = m;
      engine.reset();
    },
    [engine, params.quality, clearHistories],
  );

  const patchParams = useCallback((patch: Partial<SimParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleReset = useCallback(() => {
    engine.reset();
    clearHistories();
  }, [engine, clearHistories]);

  const handleClear = useCallback(() => {
    engine.clear();
    clearHistories();
  }, [engine, clearHistories]);

  const handleEquilibrium = useCallback(
    (action: 'addA' | 'addB' | 'removeC') => {
      if (action === 'addA') engine.spawn('A', 20);
      else if (action === 'addB') engine.spawn('B', 20);
      else engine.removeKind('C', Math.max(5, Math.floor(engine.stats.countC / 2)));
    },
    [engine],
  );

  const handleTitration = useCallback(
    (action: 'drop' | 'drops5' | 'auto' | 'restart') => {
      const tit = engine.titration;
      if (action === 'drop') tit.addDrops(1);
      else if (action === 'drops5') tit.addDrops(5);
      else if (action === 'auto') tit.autoDrip = !tit.autoDrip;
      else tit.reset();
      setAutoDrip(tit.autoDrip);
    },
    [engine],
  );

  const handleScreenshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `chemlab-${mode}-${Date.now()}.png`;
    a.click();
  }, [mode]);

  const handleExport = useCallback(() => {
    const summary = {
      app: 'ChemLab (SimLab module)',
      exportedAt: new Date().toISOString(),
      mode,
      view,
      preset: presetId,
      params,
      stats: engine.stats,
      probes: probes.map((p, i) => ({ n: i + 1, x: Math.round(p.x), y: Math.round(p.y) })),
      note: 'Educational simulator output — abstract units, not lab data.',
    };
    const blob = new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chemlab-${mode}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, [engine, mode, view, presetId, params, probes]);

  const molProps = mode === 'bonds' ? engine.molecule.properties() : null;
  const blurb = presetId ? (presetById(presetId)?.blurb ?? '') : '';
  const explanation = useMemo(
    () => explain(mode, view, params, stats, blurb, molProps, histories.current.equivalenceV, engine.titration.vAdded),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, view, params, stats, blurb],
  );

  const probeHistories: ProbeHistory[] = probes.map((p) => probeHist.current.get(p.id)).filter((p): p is ProbeHistory => !!p);

  return (
    <div className="app">
      <TopBar
        presets={PRESETS}
        activePreset={presetId}
        onPreset={applyPreset}
        running={running}
        onToggleRun={() => setRunning((r) => !r)}
        onStep={() => {
          setRunning(false);
          frame.current.running = false;
          frame.current.pendingSteps += 1;
        }}
        onReset={handleReset}
        onClear={handleClear}
        onScreenshot={handleScreenshot}
        onExport={handleExport}
      />
      <div className="main">
        <ModePanel
          mode={mode}
          onMode={changeMode}
          tool={tool}
          onTool={setTool}
          element={element}
          onElement={setElement}
          onAddKind={(k) => engine.spawn(k, 15)}
          probeCount={probes.length}
          onClearProbes={() => {
            setProbes([]);
            probeHist.current.clear();
          }}
        />
        <SimulationCanvas
          engine={engine}
          frame={frame}
          canvasRef={canvasRef}
          onAddProbe={(p) => setProbes((prev) => [...prev, p])}
          onRemoveProbe={(id) => {
            setProbes((prev) => prev.filter((p) => p.id !== id));
            probeHist.current.delete(id);
          }}
        />
        <ControlPanel
          mode={mode}
          view={view}
          onView={setView}
          params={params}
          onParams={patchParams}
          histories={histories.current}
          probeHistories={probeHistories}
          explanation={explanation}
          molProps={molProps}
          onEquilibriumAction={handleEquilibrium}
          onTitrationAction={handleTitration}
          autoDrip={autoDrip}
          onClearMolecule={() => engine.molecule.clear()}
        />
      </div>
      <StatsBar stats={stats} mode={mode} />
    </div>
  );
}
