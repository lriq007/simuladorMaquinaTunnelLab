import { useEffect, useRef, useState } from 'react';
import type { CalloutPoint, HotspotPoint, HoverPartInfo } from '../three/BichoScene';
import { EXPLODED_CALLOUTS, MODULES } from '../sim/machine';
import { store, useUi } from '../state/store';

/** Marcadores de módulos, etiquetas descriptivas con líneas guía en vista explosionada e inspector hover. */
export function Hotspots({
  register,
  registerCallouts,
  registerHover,
}: {
  register: (fn: (pts: HotspotPoint[]) => void) => void;
  registerCallouts: (fn: (pts: CalloutPoint[]) => void) => void;
  registerHover: (fn: (info: HoverPartInfo | null) => void) => void;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const calloutRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lineRefs = useRef<Record<string, SVGLineElement | null>>({});
  const pinRefs = useRef<Record<string, SVGCircleElement | null>>({});
  const selected = useUi((s) => s.selected);
  const [hover, setHover] = useState<HoverPartInfo | null>(null);

  useEffect(() => {
    register((pts) => {
      for (const p of pts) {
        const el = refs.current[p.id];
        if (!el) continue;
        el.style.transform = `translate(${p.x - 9}px, ${p.y - 9}px)`;
        el.style.visibility = p.visible ? 'visible' : 'hidden';
      }
    });
  }, [register]);

  useEffect(() => {
    registerCallouts((pts) => {
      for (const p of pts) {
        const el = calloutRefs.current[p.id];
        const line = lineRefs.current[p.id];
        const pin = pinRefs.current[p.id];
        if (el) {
          el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
          el.style.visibility = p.visible ? 'visible' : 'hidden';
          el.style.opacity = p.visible ? String(p.opacity) : '0';
        }
        if (line && pin) {
          const vis = p.visible ? 'visible' : 'hidden';
          line.style.visibility = vis;
          pin.style.visibility = vis;
          line.style.opacity = p.visible ? String(p.opacity * 0.7) : '0';
          pin.style.opacity = p.visible ? String(p.opacity) : '0';
          if (p.visible) {
            const boxW = el?.offsetWidth || 190;
            const boxH = el?.offsetHeight || 24;
            const lx = Math.max(p.x, Math.min(p.ax, p.x + boxW));
            const ly = p.ay < p.y ? p.y : p.y + boxH;
            line.setAttribute('x1', String(Math.round(lx)));
            line.setAttribute('y1', String(Math.round(ly)));
            line.setAttribute('x2', String(Math.round(p.ax)));
            line.setAttribute('y2', String(Math.round(p.ay)));
            pin.setAttribute('cx', String(Math.round(p.ax)));
            pin.setAttribute('cy', String(Math.round(p.ay)));
          }
        }
      }
    });
  }, [registerCallouts]);

  useEffect(() => {
    registerHover((info) => {
      setHover((prev) => {
        if (!info && !prev) return prev;
        if (info && prev && info.label === prev.label && Math.abs(info.x - prev.x) < 4 && Math.abs(info.y - prev.y) < 4) {
          return prev;
        }
        return info;
      });
    });
  }, [registerHover]);

  return (
    <div className="hotspots">
      <svg className="callout-svg" aria-hidden="true">
        {EXPLODED_CALLOUTS.map((co) => (
          <g key={co.id}>
            <line
              ref={(el) => {
                lineRefs.current[co.id] = el;
              }}
              stroke={co.color}
              strokeWidth="1.2"
              strokeDasharray="3 2"
              style={{ visibility: 'hidden', opacity: 0 }}
            />
            <circle
              ref={(el) => {
                pinRefs.current[co.id] = el;
              }}
              r="3"
              fill={co.color}
              stroke="#0a0e18"
              strokeWidth="1"
              style={{ visibility: 'hidden', opacity: 0 }}
            />
          </g>
        ))}
      </svg>

      {MODULES.map((m) => (
        <button
          key={m.id}
          ref={(el) => {
            refs.current[m.id] = el;
          }}
          type="button"
          className={`hotspot${selected === m.id ? ' active' : ''}`}
          style={{ visibility: 'hidden' }}
          aria-label={`Ver ${m.name}`}
          onClick={() => store.set({ selected: selected === m.id ? null : m.id, autoDemo: false })}
        >
          <span className="pin">{m.index}</span>
          <span className="name">{m.name}</span>
        </button>
      ))}

      {EXPLODED_CALLOUTS.map((co) => (
        <button
          key={co.id}
          ref={(el) => {
            calloutRefs.current[co.id] = el;
          }}
          type="button"
          className={`callout${selected === co.moduleId ? ' active' : ''}`}
          style={{ visibility: 'hidden', opacity: 0 }}
          onClick={() => store.set({ selected: co.moduleId, autoDemo: false })}
          title={co.detail}
        >
          <span className="dot" style={{ background: co.color }} />
          <span className="lbl">{co.label}</span>
        </button>
      ))}

      {hover && (
        <div className="part-tip" style={{ transform: `translate(${Math.round(hover.x + 16)}px, ${Math.round(hover.y - 34)}px)` }}>
          <span className="sq" />
          <span>{hover.label}</span>
        </div>
      )}
    </div>
  );
}
