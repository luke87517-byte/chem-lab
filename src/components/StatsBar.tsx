import { MODE_LABEL, type ExperimentMode, type SimStats } from '../sim/types';

interface Props {
  stats: SimStats;
  mode: ExperimentMode;
}

function Cell({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="stat-cell">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
    </div>
  );
}

export function StatsBar({ stats, mode }: Props) {
  const s = stats;
  const reactive = mode === 'kinetics' || mode === 'energy' || mode === 'equilibrium';
  return (
    <div className="statsbar">
      <Cell label="MODE" value={MODE_LABEL[mode]} accent="#53e0ff" />
      <Cell label="TIME" value={`${s.time.toFixed(1)} s`} />
      <Cell label="TEMP" value={`${s.temperature.toFixed(0)} K`} accent="#ff9a3c" />
      <Cell label="PRESSURE" value={s.pressure.toFixed(1)} />
      {reactive ? (
        <>
          <Cell label="[A] / [B]" value={`${s.countA} / ${s.countB}`} />
          <Cell label="[C]" value={String(s.countC)} accent="#6dffb8" />
          <Cell label="RXN RATE" value={`${s.reactionRate.toFixed(1)}/s`} />
          <Cell label="YIELD" value={`${s.yieldPct.toFixed(0)}%`} accent="#6dffb8" />
        </>
      ) : mode === 'titration' ? (
        <>
          <Cell label="pH" value={s.ph.toFixed(2)} accent="#6dffb8" />
        </>
      ) : (
        <>
          <Cell label="PARTICLES" value={String(s.countTotal)} />
          <Cell label="COLL/S" value={s.collisionRate.toFixed(0)} />
        </>
      )}
      {mode === 'phase' && <Cell label="PHASE" value={s.phase} accent="#a06bff" />}
      {mode === 'gas' && <Cell label="PV/nT" value={s.pvOverNT.toFixed(2)} accent="#a06bff" />}
      <Cell label="ENERGY" value={s.kineticEnergy.toFixed(0)} />
      <Cell label="FPS" value={String(s.fps)} />
      <div className="stats-disclaimer">
        ChemLab is an educational simulator — not professional chemistry research, lab-safety guidance, medical advice, or industrial validation.
      </div>
    </div>
  );
}
