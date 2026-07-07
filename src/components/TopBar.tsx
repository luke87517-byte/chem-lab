import type { Preset } from '../sim/presets';

interface Props {
  presets: Preset[];
  activePreset: string | null;
  onPreset: (id: string) => void;
  running: boolean;
  onToggleRun: () => void;
  onStep: () => void;
  onReset: () => void;
  onClear: () => void;
  onScreenshot: () => void;
  onExport: () => void;
}

export function TopBar(p: Props) {
  return (
    <div className="topbar">
      <div className="brand">
        <svg width="26" height="26" viewBox="0 0 32 32">
          <rect width="32" height="32" rx="7" fill="#0a101c" stroke="rgba(83,224,255,0.3)" />
          <circle cx="11" cy="13" r="4.4" fill="#53e0ff" opacity="0.9" />
          <circle cx="21.5" cy="19.5" r="3.4" fill="#ff5ad0" opacity="0.9" />
          <circle cx="20" cy="9" r="2.6" fill="#6dffb8" opacity="0.9" />
          <path d="M14.5 15.5l4 2.5M14.8 11.5l3-1.6" stroke="#a06bff" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <div>
          <div className="brand-name">CHEMLAB</div>
          <div className="brand-sub">SimLab · Molecular Sandbox</div>
        </div>
      </div>

      <div className="presets">
        {p.presets.map((preset) => (
          <button
            key={preset.id}
            className={`preset-chip${p.activePreset === preset.id ? ' active' : ''}`}
            onClick={() => p.onPreset(preset.id)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="transport">
        <button className="tbtn primary" onClick={p.onToggleRun} title={p.running ? 'Pause' : 'Play'}>
          {p.running ? '❚❚' : '▶'}
        </button>
        <button className="tbtn" onClick={p.onStep} title="Step one frame">
          ⇥
        </button>
        <button className="tbtn" onClick={p.onReset} title="Reset simulation">
          ↺
        </button>
        <button className="tbtn" onClick={p.onClear} title="Clear experiment">
          ✕
        </button>
        <div className="tsep" />
        <button className="tbtn" onClick={p.onScreenshot} title="Export screenshot (PNG)">
          ⬇︎IMG
        </button>
        <button className="tbtn" onClick={p.onExport} title="Export experiment summary (JSON)">
          ⬇︎JSON
        </button>
      </div>
    </div>
  );
}
