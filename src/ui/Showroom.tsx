import { useState } from 'react';
import { HERO_STATS, MODULE_BY_ID, MODULES, type ModuleSpec } from '../sim/machine';
import { store, useUi } from '../state/store';
import { Icon, Slider, Toggle } from './common';

const COMPLEXITY: Record<ModuleSpec['complexity'], number> = {
  'Media-baja': 2,
  Media: 3,
  'Media-alta': 4,
  Alta: 5,
};

function SpecSheet({ m }: { m: ModuleSpec }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <aside key={m.id} className={`spec panel sheet${collapsed ? ' collapsed' : ''}`} aria-label={`Ficha de ${m.name}`}>
      <button type="button" className="sheet-toggle" onClick={() => setCollapsed((v) => !v)}>
        <span>
          {m.index} · {m.name}
        </span>
        <Icon.chevron up={collapsed} />
      </button>
      <div className="hero">
        <div className="t-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="sq" /> Módulo {m.index}
        </div>
        <h2>{m.name}</h2>
        <div className="tag">{m.tagline}</div>
        <div className="big" style={{ marginTop: 18 }}>
          {m.hero.value}
          {m.hero.unit && <small>{m.hero.unit}</small>}
        </div>
        <div className="t-label" style={{ marginTop: 6 }}>
          {m.hero.caption}
        </div>
      </div>
      <div className="panel-body" style={{ borderBottom: '1px solid var(--line)' }}>
        <p>{m.description}</p>
      </div>
      <dl>
        {m.specs.map((s) => (
          <div className="row" key={s.label}>
            <dt>{s.label}</dt>
            <dd>
              {s.value}
              {s.unit && <small>{s.unit}</small>}
            </dd>
            {s.note && <div className="note">{s.note}</div>}
          </div>
        ))}
      </dl>
      <div className="risk">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="t-label">Complejidad · {m.complexity}</span>
          <span className="meter-sq" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((i) => (
              <i key={i} className={i <= COMPLEXITY[m.complexity] ? 'on' : ''} />
            ))}
          </span>
        </div>
        <p style={{ fontSize: 14 }}>{m.risk}</p>
      </div>
    </aside>
  );
}

export function ShowroomPanel() {
  const selected = useUi((s) => s.selected);
  const explode = useUi((s) => s.explode);
  const cutaway = useUi((s) => s.cutaway);
  const demo = useUi((s) => s.demoAnimations);
  const autoDemo = useUi((s) => s.autoDemo);
  const showLabels = useUi((s) => s.showLabels);

  return (
    <>
      <nav className="modlist panel" aria-label="Módulos">
        <div className="panel-head">
          <span className="t-label">Módulos · frente → cola</span>
        </div>
        <ol>
          {MODULES.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                aria-pressed={selected === m.id}
                onClick={() => store.set({ selected: selected === m.id ? null : m.id, autoDemo: false })}
              >
                <span className="idx">{m.index}</span>
                <span className="nm">{m.name}</span>
                <span className="sq" />
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {selected ? (
        <SpecSheet m={MODULE_BY_ID[selected]} />
      ) : (
        <aside className="overview panel" aria-label="Resumen">
          <div className="panel-head">
            <span className="sq" />
            <span className="t-label">B.I.C.H.O. · Ficha general</span>
          </div>
          {HERO_STATS.map((s) => (
            <div className="stat" key={s.caption}>
              <div className="t-num">
                {s.value}
                {s.unit && <small>{s.unit}</small>}
              </div>
              <div className="t-label" style={{ marginTop: 6 }}>
                {s.caption}
              </div>
            </div>
          ))}
          <div className="stat">
            <div className="t-num">
              ≈7,5–13<small>KW</small>
            </div>
            <div className="t-label" style={{ marginTop: 6 }}>
              Potencia · 100 % eléctrica · tablero 20 kW
            </div>
          </div>
        </aside>
      )}

      {autoDemo && (
        <div className="demo-badge">
          <span className="sq" /> Recorrido automático · toque para tomar el control
        </div>
      )}

      <div className="dock panel" role="toolbar" aria-label="Vista">
        <Slider
          label="Vista explosionada"
          value={Math.round(explode * 100)}
          min={0}
          max={100}
          unit="%"
          onChange={(v) => store.set({ explode: v / 100, autoDemo: false })}
        />
        <span className="sep" />
        <Toggle label="Corte" on={cutaway} onChange={(v) => store.set({ cutaway: v, autoDemo: false })} title="Corta carcasas exteriores y bolsa (C)" />
        <Toggle label="Etiquetas" on={showLabels} onChange={(v) => store.set({ showLabels: v })} title="Muestra los nombres de las piezas al expandir" />
        <Toggle label="En marcha" on={demo} onChange={(v) => store.set({ demoAnimations: v })} title="Cabezal, orugas y dirección en movimiento" />
        <Toggle label="Recorrido" on={autoDemo} onChange={(v) => store.set({ autoDemo: v, selected: v ? store.get().selected : null })} title="Recorrido automático para el stand" />
      </div>

      <div className="hint">Arrastre para girar · rueda para acercar · pase el cursor sobre una pieza para identificarla</div>
    </>
  );
}
