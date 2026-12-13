import { useEffect, useState, type ReactNode } from 'react';
import { sim } from '../sim/instance';
import type { Snapshot } from '../sim/physics';

/** Lee la instantánea de la simulación a ~10 Hz. */
export function useSnapshot(hz = 10): Snapshot {
  const [snap, setSnap] = useState(sim.snapshot);
  useEffect(() => {
    const id = window.setInterval(() => setSnap(sim.snapshot), 1000 / hz);
    return () => window.clearInterval(id);
  }, [hz]);
  return snap;
}

/** Fuerza un re-render cuando cambian los controles de la simulación. */
export function useTick(hz = 10) {
  const [, set] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => set((v) => v + 1), 1000 / hz);
    return () => window.clearInterval(id);
  }, [hz]);
}

export function fmt(n: number, d = 1) {
  if (Math.abs(n) < 0.5 * Math.pow(10, -d)) n = 0;
  return n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function Slider(props: {
  label: string;
  labelNode?: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  display?: string;
  onChange: (v: number) => void;
  id?: string;
}) {
  const { label, labelNode, value, min, max, step = 1, unit, display, onChange } = props;
  const p = ((value - min) / (max - min)) * 100;
  const id = props.id ?? `s-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className="slider">
      <label className="t-label" htmlFor={id}>
        {labelNode ?? label}
      </label>
      <span className="val">
        {display ?? fmt(value, step < 1 ? 1 : 0)}
        {unit && <small>{unit}</small>}
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--p' as string]: `${p}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export function Toggle(props: { label: string; on: boolean; onChange: (v: boolean) => void; title?: string }) {
  return (
    <button type="button" className="toggle" aria-pressed={props.on} title={props.title} onClick={() => props.onChange(!props.on)}>
      <span className="box" aria-hidden="true" />
      {props.label}
    </button>
  );
}

export function Seg<T extends string | number>(props: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Barra segmentada en cuadrados (motivo de marca). */
export function SegBar({ value, n = 16, hot = 0.75, crit = 0.92 }: { value: number; n?: number; hot?: number; crit?: number }) {
  const on = Math.round(Math.max(0, Math.min(1, value)) * n);
  return (
    <div className="bar" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const f = (i + 1) / n;
        const cls = i < on ? `on${f > crit ? ' crit' : f > hot ? ' hot' : ''}` : '';
        return <i key={i} className={cls} />;
      })}
    </div>
  );
}

const ic = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'square' as const };
export const Icon = {
  soundOn: () => (
    <svg viewBox="0 0 16 16" {...ic}>
      <path d="M2 6h3l4-3v10l-4-3H2z" />
      <path d="M11.5 5.5a3.5 3.5 0 0 1 0 5M13 3.5a6 6 0 0 1 0 9" />
    </svg>
  ),
  soundOff: () => (
    <svg viewBox="0 0 16 16" {...ic}>
      <path d="M2 6h3l4-3v10l-4-3H2z" />
      <path d="M11 6l4 4M15 6l-4 4" />
    </svg>
  ),
  full: () => (
    <svg viewBox="0 0 16 16" {...ic}>
      <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
    </svg>
  ),
  quality: () => (
    <svg viewBox="0 0 16 16" {...ic}>
      <rect x="2" y="3" width="12" height="9" />
      <path d="M5 14h6" />
    </svg>
  ),
  info: () => (
    <svg viewBox="0 0 16 16" {...ic}>
      <rect x="2" y="2" width="12" height="12" />
      <path d="M8 7v5M8 4.5v.5" />
    </svg>
  ),
  chevron: ({ up }: { up?: boolean }) => (
    <svg viewBox="0 0 16 16" {...ic} style={{ width: 14, height: 14 }}>
      <path d={up ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} />
    </svg>
  ),
};
