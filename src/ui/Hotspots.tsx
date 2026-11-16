import { useEffect, useRef } from 'react';
import type { HotspotPoint } from '../three/BichoScene';
import { MODULES } from '../sim/machine';
import { store, useUi } from '../state/store';

/** Marcadores cuadrados sobre cada módulo; la escena escribe sus posiciones cada cuadro. */
export function Hotspots({ register }: { register: (fn: (pts: HotspotPoint[]) => void) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const selected = useUi((s) => s.selected);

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

  return (
    <div className="hotspots">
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
    </div>
  );
}
