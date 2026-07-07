import { ELEMENTS } from '../sim/molecule';
import { MODE_LABEL, type ElementId, type ExperimentMode, type Tool } from '../sim/types';

interface Props {
  mode: ExperimentMode;
  onMode: (m: ExperimentMode) => void;
  tool: Tool;
  onTool: (t: Tool) => void;
  element: ElementId;
  onElement: (el: ElementId) => void;
  onAddKind: (kind: 'A' | 'B') => void;
  probeCount: number;
  onClearProbes: () => void;
}

const MODES: { id: ExperimentMode; icon: string; desc: string }[] = [
  { id: 'motion', icon: '◦◦◦', desc: 'MD sandbox' },
  { id: 'kinetics', icon: 'A+B', desc: 'reaction rates' },
  { id: 'energy', icon: '⛰', desc: 'activation barrier' },
  { id: 'equilibrium', icon: '⇌', desc: 'A + B ⇌ C' },
  { id: 'gas', icon: '⤢', desc: 'piston chamber' },
  { id: 'phase', icon: '❄→♨', desc: 'solid · liquid · gas' },
  { id: 'titration', icon: 'pH', desc: 'acid / base curve' },
  { id: 'bonds', icon: '⬡', desc: 'molecule builder' },
];

export function ModePanel(p: Props) {
  const particleModes = p.mode !== 'titration' && p.mode !== 'bonds';
  const reactive = p.mode === 'kinetics' || p.mode === 'energy' || p.mode === 'equilibrium';
  return (
    <div className="panel tool-panel">
      <div className="tool-group">
        <div className="panel-label">Experiment Mode</div>
        {MODES.map((m) => (
          <button key={m.id} className={`tool-btn${p.mode === m.id ? ' active' : ''}`} onClick={() => p.onMode(m.id)}>
            <span className="mode-icon">{m.icon}</span>
            <span>
              <span className="mode-name">{MODE_LABEL[m.id]}</span>
              <span className="orbital-desc">{m.desc}</span>
            </span>
          </button>
        ))}
      </div>

      {p.mode === 'bonds' ? (
        <>
          <div className="tool-group">
            <div className="panel-label">Atoms</div>
            <div className="element-grid">
              {(Object.keys(ELEMENTS) as ElementId[]).map((el) => (
                <button
                  key={el}
                  className={`element-btn${p.element === el && p.tool === 'select' ? ' active' : ''}`}
                  style={{ ['--el-color' as string]: ELEMENTS[el].color }}
                  onClick={() => {
                    p.onElement(el);
                    p.onTool('select');
                  }}
                  title={`${ELEMENTS[el].label} · valence ${ELEMENTS[el].valence}`}
                >
                  {el}
                </button>
              ))}
            </div>
          </div>
          <div className="tool-group">
            <div className="panel-label">Builder Tools</div>
            <button className={`tool-btn${p.tool === 'select' ? ' active' : ''}`} onClick={() => p.onTool('select')}>
              <span className="mode-icon">✛</span>
              <span>
                <span className="mode-name">Place / Move</span>
                <span className="orbital-desc">click empty space to place {p.element}</span>
              </span>
            </button>
            <button className={`tool-btn${p.tool === 'bond' ? ' active' : ''}`} onClick={() => p.onTool('bond')}>
              <span className="mode-icon">—</span>
              <span>
                <span className="mode-name">Bond</span>
                <span className="orbital-desc">drag atom → atom · again = double</span>
              </span>
            </button>
            <button className={`tool-btn${p.tool === 'erase' ? ' active' : ''}`} onClick={() => p.onTool('erase')}>
              <span className="mode-icon">⌫</span>
              <span>
                <span className="mode-name">Erase</span>
                <span className="orbital-desc">click atom or bond to remove</span>
              </span>
            </button>
          </div>
        </>
      ) : (
        <div className="tool-group">
          <div className="panel-label">Tools</div>
          <button className={`tool-btn${p.tool === 'select' ? ' active' : ''}`} onClick={() => p.onTool('select')}>
            <span className="mode-icon">✛</span>
            <span>
              <span className="mode-name">Stir</span>
              <span className="orbital-desc">drag on canvas to push molecules</span>
            </span>
          </button>
          {p.mode !== 'titration' && (
            <button className={`tool-btn${p.tool === 'probe' ? ' active' : ''}`} onClick={() => p.onTool('probe')}>
              <span className="mode-icon">◎</span>
              <span>
                <span className="mode-name">Probe</span>
                <span className="orbital-desc">click to place a sensor region</span>
              </span>
            </button>
          )}
          {p.probeCount > 0 && (
            <button className="tool-btn subtle" onClick={p.onClearProbes}>
              <span className="mode-icon">○</span>
              <span>
                <span className="mode-name">Clear probes ({p.probeCount})</span>
              </span>
            </button>
          )}
        </div>
      )}

      {reactive && (
        <div className="tool-group">
          <div className="panel-label">Inject</div>
          <div className="inject-row">
            <button className="inject-btn a" onClick={() => p.onAddKind('A')}>
              + A
            </button>
            <button className="inject-btn b" onClick={() => p.onAddKind('B')}>
              + B
            </button>
          </div>
        </div>
      )}

      {particleModes && (
        <div className="tool-group legend-group">
          <div className="panel-label">Legend</div>
          {reactive ? (
            <>
              <div className="legend-row">
                <span className="dot" style={{ background: '#53e0ff' }} /> Reactant A
              </div>
              <div className="legend-row">
                <span className="dot" style={{ background: '#ff5ad0' }} /> Reactant B
              </div>
              <div className="legend-row">
                <span className="dot" style={{ background: '#6dffb8' }} /> Product C
              </div>
              <div className="legend-row">
                <span className="dot" style={{ background: '#ffd278' }} /> Catalyst site
              </div>
            </>
          ) : (
            <div className="legend-row">
              <span className="dot" style={{ background: '#53e0ff' }} /> Abstract molecules
            </div>
          )}
        </div>
      )}
    </div>
  );
}
