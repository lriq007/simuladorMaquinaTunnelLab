import { useEffect, useState } from 'react';
import { sim } from '../sim/instance';
import { pilotDirectionLabel } from '../sim/physics';
import { store, useUi } from '../state/store';
import { fmt, Icon, Slider, Toggle, useSnapshot } from './common';
import { PolarPad } from './PolarPad';

interface Stage {
  id: string;
  label: string;
  apply: () => void;
  note: (a: number) => string;
}

const STAGES: Stage[] = [
  {
    id: 'neutral',
    label: '1 · Recto',
    apply: () => sim.setRings(0, 180),
    note: (a) =>
      `Las cuñas quedan opuestas (φ = 180°). La inclinación de una anula la de la otra y el frente queda alineado con el cuerpo: 0° de ${fmt(2 * a, 0)}° posibles.`,
  },
  {
    id: 'half',
    label: '2 · Gira la cuña 1',
    apply: () => sim.setRings(90, 90),
    note: () =>
      'Al girar los anillos dejan de anularse. El frente se inclina una parte del máximo, en la dirección que marca el giro de la primera cuña.',
  },
  {
    id: 'max',
    label: '3 · Máximo',
    apply: () => sim.setRings(90, 0),
    note: (a) =>
      `Con las dos cuñas alineadas (φ = 0°) las inclinaciones se suman: ${fmt(a, 0)}° + ${fmt(a, 0)}° = ${fmt(2 * a, 0)}°. El doble de los 5° que exige la curva de la competencia.`,
  },
  {
    id: 'left',
    label: '4 · Izquierda',
    apply: () => sim.setPilotSteer(180, 8),
    note: () =>
      'Para apuntar a cualquier dirección basta coordinar el giro de los dos anillos. No hay pistones, bombas ni aceite a presión en el túnel.',
  },
];

function Theory({ alpha, onClose }: { alpha: number; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const R = 2.0 / (2 * Math.sin(((2 * alpha) * Math.PI) / 360));
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Cómo funciona la dirección" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <span className="sq" />
          <span className="t-title" style={{ fontSize: 18 }}>
            Cómo gira B.I.C.H.O.
          </span>
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={onClose}>
            Cerrar
          </button>
        </div>
        <div className="panel-body">
          <p>
            Entre el reductor de fricción y el cabezal hay una base fija y dos anillos cortados en cuña de {fmt(alpha, 0)}°. Cada anillo
            gira por su lado con un motor eléctrico. Es el mismo principio de los prismas de Risley y de la tobera giratoria del F-35B.
          </p>
          <div className="eq">{`Q = Rz(θ₁) · Ry(α) · Rz(φ) · Ry(α)

cos δ = cos²α − sin²α · cos φ      (δ: inclinación del frente)
δ = 0      cuando φ = 180°  (cuñas opuestas)
δ = 2α     cuando φ = 0°    (cuñas alineadas)`}</div>
          <p>
            La dirección hacia la que apunta el frente la fija θ₁ (giro del primer anillo) más un desfase que depende de φ. La cinemática
            inversa resuelve, para cualquier dirección pedida, qué ángulo debe tener cada anillo. Eso es lo que hace el diagrama polar.
          </p>
          <div className="eq">{`R = L / (2 · sin(δ/2))      L ≈ 2 m (base efectiva, aproximada)
δ = ${fmt(2 * alpha, 0)}°  →  R ≈ ${fmt(R, 1)} m`}</div>
          <p>
            El reglamento pide girar al menos 5° después de los primeros 5 m. Con {fmt(2 * alpha, 0)}° de capacidad, la curva se cumple con
            margen y sin hidráulica.
          </p>
          <p style={{ fontSize: 13, color: 'var(--text-3)' }}>
            El radio de curva usa una base efectiva supuesta; el valor real depende del suelo y de la máquina terminada.
          </p>
        </div>
      </div>
    </div>
  );
}

export function SteeringPanel() {
  const snap = useSnapshot(20);
  const showGuides = useUi((s) => s.showGuides);
  const explode = useUi((s) => s.explode);
  const theoryOpen = useUi((s) => s.theoryOpen);
  const stageId = useUi((s) => s.activeStageId);
  const [collapsed, setCollapsed] = useState(false);
  const stage = STAGES.find((s) => s.id === stageId);
  const a = sim.alphaDeg;

  return (
    <>
      <aside className={`steer-panel panel sheet${collapsed ? ' collapsed' : ''}`} aria-label="Dirección">
        <button type="button" className="sheet-toggle" onClick={() => setCollapsed((v) => !v)}>
          <span>
            Dirección · {fmt(snap.pilotTiltDeg, 1)}° {pilotDirectionLabel(snap.pilotAzimuthDeg, snap.pilotTiltDeg).toLowerCase()}
          </span>
          <Icon.chevron up={collapsed} />
        </button>
        <div className="panel-head">
          <span className="sq" />
          <span className="t-title" style={{ fontSize: 16 }}>
            Dirección Risley
          </span>
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => store.set({ theoryOpen: true })}>
            <Icon.info /> Teoría
          </button>
        </div>
        <div className="panel-body section-gap">
          <div className="pad-wrap">
            <PolarPad
              alphaDeg={a}
              kin={snap.kin}
              size={190}
              onSteer={(az, t) => {
                store.set({ activeStageId: null });
                sim.setPilotSteer(az, t);
              }}
            />
            <div className="readouts">
              <div>
                <div className="t-label">Inclinación δ</div>
                <div className="t-num">
                  {fmt(snap.pilotTiltDeg, 1)}°<small>/ {fmt(2 * a, 0)}°</small>
                </div>
              </div>
              <div>
                <div className="t-label">Hacia</div>
                <div className="t-num" style={{ fontSize: 16 }}>
                  {pilotDirectionLabel(snap.pilotAzimuthDeg, snap.pilotTiltDeg)}
                </div>
              </div>
              <div>
                <div className="t-label">Radio de curva</div>
                <div className="t-num" style={{ fontSize: 16 }}>
                  {snap.curveRadius ? `${fmt(snap.curveRadius, 1)} m` : 'Recto'}
                </div>
              </div>
            </div>
          </div>
          <div className="legend">
            <span>
              <i style={{ background: '#EF8B01' }} /> Cuña 1
            </span>
            <span>
              <i style={{ background: '#B3B6BF' }} /> Cuña 2
            </span>
            <span>
              <i style={{ background: '#FFFFFF' }} /> Resultante
            </span>
          </div>

          <Slider
            label="Cuña 1 · θ₁"
            value={Math.round(sim.theta1Target)}
            min={0}
            max={359}
            unit="°"
            onChange={(v) => {
              store.set({ activeStageId: null });
              sim.setRings(v, sim.phiTarget);
            }}
          />
          <Slider
            label="Cuña 2 relativa · φ"
            value={Math.round(sim.phiTarget)}
            min={0}
            max={359}
            unit="°"
            onChange={(v) => {
              store.set({ activeStageId: null });
              sim.setRings(sim.theta1Target, v);
            }}
          />
          <Slider
            label="Ángulo de cada cuña · α"
            value={a}
            min={3}
            max={8}
            step={0.5}
            unit="°"
            display={fmt(a, 1)}
            onChange={(v) => {
              sim.setAlpha(v);
              sim.setRings(sim.theta1Target, sim.phiTarget);
            }}
          />

          <div>
            <div className="t-label" style={{ marginBottom: 8 }}>
              Paso a paso
            </div>
            <div className="stages">
              {STAGES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="stage-btn"
                  aria-pressed={stageId === s.id}
                  onClick={() => {
                    s.apply();
                    store.set({ activeStageId: s.id });
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {stage && <div className="stage-note">{stage.note(a)}</div>}

          <Slider label="Separar piezas" value={Math.round(explode * 100)} min={0} max={100} unit="%" onChange={(v) => store.set({ explode: v / 100 })} />
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <Toggle label="Guías" on={showGuides} onChange={(v) => store.set({ showGuides: v })} />
            <button type="button" className="btn sm" onClick={() => {
              sim.setAlpha(5);
              sim.setRings(0, 180);
              store.set({ activeStageId: 'neutral', explode: 0 });
            }}>
              Restablecer
            </button>
          </div>
        </div>
      </aside>
      <div className="hint">Naranjo: cuña 1 · acero: cuña 2 · flecha naranja: hacia dónde apunta el frente</div>
      {theoryOpen && <Theory alpha={a} onClose={() => store.set({ theoryOpen: false })} />}
    </>
  );
}
