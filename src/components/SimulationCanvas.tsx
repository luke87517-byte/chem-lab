// Owns the requestAnimationFrame loop: steps the engine (fixed substeps,
// sim-speed scaled) and renders the current view. Also handles pointer
// interaction: stirring, probe placement, and bond-builder editing.

import { useEffect, useRef } from 'react';
import type { ChemEngine } from '../sim/engine';
import { renderSim, type RenderState } from '../render/renderSim';
import { WORLD_W, WORLD_H, clamp, uid, type ElementId, type ExperimentMode, type Probe, type Tool, type ViewMode } from '../sim/types';

export interface FrameState {
  running: boolean;
  mode: ExperimentMode;
  view: ViewMode;
  tool: Tool;
  element: ElementId;
  simSpeed: number;
  pendingSteps: number;
  probes: Probe[];
}

interface Props {
  engine: ChemEngine;
  frame: React.MutableRefObject<FrameState>;
  onAddProbe: (p: Probe) => void;
  onRemoveProbe: (id: string) => void;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
}

const FIXED_DT = 1 / 120; // physics substep (s)

export function SimulationCanvas({ engine, frame, onAddProbe, onRemoveProbe, canvasRef }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pointer = useRef({
    down: false,
    x: 0,
    y: 0,
    lastX: 0,
    lastY: 0,
    dragAtomId: null as string | null,
    bondFromId: null as string | null,
  });
  const hover = useRef<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d')!;

    const resize = () => {
      const availW = host.clientWidth - 28;
      const availH = host.clientHeight - 28;
      const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
      const w = Math.max(200, Math.floor(WORLD_W * scale));
      const h = Math.max(120, Math.floor(WORLD_H * scale));
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let fpsCounter = 0;
    let fpsWindow = 0;
    const wallStart = performance.now();

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const fs = frame.current;
      let dtReal = (now - last) / 1000;
      last = now;
      dtReal = Math.min(dtReal, 0.1); // avoid spiral of death after tab sleep

      fpsCounter += 1;
      fpsWindow += dtReal;
      if (fpsWindow >= 1) {
        engine.stats.fps = Math.round(fpsCounter / fpsWindow);
        fpsCounter = 0;
        fpsWindow = 0;
      }

      // stir impulse while dragging with the select tool
      if (pointer.current.down && fs.tool === 'select' && fs.mode !== 'bonds' && fs.mode !== 'titration') {
        const px = pointer.current.x;
        const py = pointer.current.y;
        const dx = px - pointer.current.lastX;
        const dy = py - pointer.current.lastY;
        if (dx !== 0 || dy !== 0) {
          for (const pt of engine.particles) {
            const d2 = (pt.x - px) ** 2 + (pt.y - py) ** 2;
            if (d2 < 90 * 90) {
              const fall = 1 - Math.sqrt(d2) / 90;
              pt.vx += dx * 18 * fall;
              pt.vy += dy * 18 * fall;
            }
          }
        }
        pointer.current.lastX = px;
        pointer.current.lastY = py;
      }

      if (fs.running) {
        acc += dtReal * fs.simSpeed;
        acc = Math.min(acc, FIXED_DT * 10);
        while (acc >= FIXED_DT) {
          engine.step(FIXED_DT);
          acc -= FIXED_DT;
        }
      } else if (fs.pendingSteps > 0) {
        for (let i = 0; i < fs.pendingSteps; i++) {
          for (let k = 0; k < 4; k++) engine.step(FIXED_DT);
        }
        fs.pendingSteps = 0;
      }

      // bond-builder atom drag
      if (pointer.current.dragAtomId && fs.mode === 'bonds') {
        const atom = engine.molecule.atoms.find((a) => a.id === pointer.current.dragAtomId);
        if (atom) {
          atom.x = pointer.current.x;
          atom.y = pointer.current.y;
          atom.vx = 0;
          atom.vy = 0;
        }
      }

      const dpr = window.devicePixelRatio || 1;
      const scaleX = canvas.width / dpr / WORLD_W;
      ctx.setTransform(dpr * scaleX, 0, 0, dpr * scaleX, 0, 0);
      const rs: RenderState = {
        view: fs.view,
        tool: fs.tool,
        probes: fs.probes,
        hoverAtom: hover.current,
        bondDrag:
          pointer.current.bondFromId && fs.mode === 'bonds'
            ? { fromId: pointer.current.bondFromId, x: pointer.current.x, y: pointer.current.y }
            : null,
        wallClock: (now - wallStart) / 1000,
      };
      renderSim(ctx, engine, rs);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [engine, frame, canvasRef]);

  const toWorld = (e: React.PointerEvent): [number, number] => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * WORLD_W;
    const y = ((e.clientY - rect.top) / rect.height) * WORLD_H;
    return [clamp(x, 0, WORLD_W), clamp(y, 0, WORLD_H)];
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const [x, y] = toWorld(e);
    const fs = frame.current;
    pointer.current.down = true;
    pointer.current.x = x;
    pointer.current.y = y;
    pointer.current.lastX = x;
    pointer.current.lastY = y;

    if (fs.mode === 'bonds') {
      const mol = engine.molecule;
      const atom = mol.atomAt(x, y);
      if (fs.tool === 'erase') {
        if (atom) mol.removeAtom(atom.id);
        else {
          const bond = mol.bondAt(x, y);
          if (bond) mol.removeBond(bond.id);
        }
      } else if (fs.tool === 'bond') {
        if (atom) pointer.current.bondFromId = atom.id;
      } else {
        // select: drag existing atom or place a new one
        if (atom) pointer.current.dragAtomId = atom.id;
        else mol.addAtom(fs.element, x, y);
      }
      return;
    }

    if (fs.tool === 'probe' && fs.mode !== 'titration') {
      // clicking an existing probe removes it; empty space adds one (max 4)
      const hit = fs.probes.find((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < 60 * 60);
      if (hit) onRemoveProbe(hit.id);
      else if (fs.probes.length < 4) onAddProbe({ id: uid('probe'), x, y });
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const [x, y] = toWorld(e);
    pointer.current.x = x;
    pointer.current.y = y;
    if (frame.current.mode === 'bonds') {
      hover.current = engine.molecule.atomAt(x, y)?.id ?? null;
    }
  };

  const onPointerUp = () => {
    const fs = frame.current;
    if (fs.mode === 'bonds' && pointer.current.bondFromId) {
      const target = engine.molecule.atomAt(pointer.current.x, pointer.current.y);
      if (target && target.id !== pointer.current.bondFromId) {
        engine.molecule.cycleBond(pointer.current.bondFromId, target.id);
      }
    }
    pointer.current.down = false;
    pointer.current.dragAtomId = null;
    pointer.current.bondFromId = null;
  };

  const hint =
    frame.current.mode === 'bonds'
      ? 'place · drag to move · bond tool: drag between atoms'
      : frame.current.tool === 'probe'
        ? 'click to place a probe · click a probe to remove it'
        : 'drag to stir the mixture';

  return (
    <div className="canvas-host" ref={hostRef}>
      <canvas
        ref={canvasRef}
        className="sim-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      />
      <div className="canvas-hint">{hint}</div>
    </div>
  );
}
