import { useEffect, useState } from 'react';
import { MAX_STEER_TILT_DEG, OBLIQUE_JOINT_DEG } from '../sim/machine';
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
    label: '1 · Recto (0°)',
    apply: () => sim.setRings(0, 180),
    note: () =>
      'Con ψ = 0° (φ = 180°) las bridas oblicuas de 10° quedan opuestas y el cabezal apunta recto (β = 0°).',
  },
  {
    id: 'operacion',
    label: '2 · Operación (1,7°)',
    apply: () => sim.setPilotSteer(90, 1.7),
    note: () =>
      'Límite operativo nominal (β ≤ 1,7°): M1 orienta el plano vertical y M2 gira la brida oblicua para seguir la trayectoria en U.',
  },
  {
    id: 'maniobra',
    label: '3 · Maniobra (5°)',
    apply: () => sim.setPilotSteer(90, 5),
    note: () =>
      'Inclinación de maniobra (β = 5°): coincide con la rampa de lanzamiento a −5° y la curva mínima exigida por NABC 2027.',
  },
  {
    id: 'max',
    label: '4 · Tope (10°)',
    apply: () => sim.setPilotSteer(270, 10),
    note: () =>
      'Tope por software y finales de carrera (β = 10°). El cabezal va apernado a la brida delantera y rueda con ella, sin hidráulica.',
  },
];

function Theory({ alpha, onClose }: { alpha: number; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const R = 2.3 / (2 * Math.sin((MAX_STEER_TILT_DEG * Math.PI) / 360));
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Cómo funciona el Director" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <span className="sq" />
          <span className="t-title" style={{ fontSize: 18 }}>
            Director · Mando polar M1/M2
          </span>
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={onClose}>
            Cerrar
          </button>
        </div>
        <div className="panel-body">
          <p>
            Inspirado en la tobera vectorial del avión F-35, el Director articula el frente hasta {fmt(alpha, 0)}° en cualquier dirección
            mediante 2 cuñas giratorias —Cuña 1 (naranjo) y Cuña 2 (aluminio)— sobre rodamientos de 66 bolas (corona Z76 / piñón Z14)
            y apoyo trasero con reductor de fricción de 60 rodillos UHMW.
          </p>
          <div className="eq">{`β = acos(cos²${fmt(alpha, 0)}° + sen²${fmt(alpha, 0)}° · cos ψ)      (ψ = 180° − φ)
Operación ≤ 1,7° · Maniobra ≥ 5° · Máximo = ${MAX_STEER_TILT_DEG}°`}</div>
          <p>
            Las dos cuñas pueden girar separadas o combinadas según la curva deseada. Por su centro libre de ≈18 cm pasan la manguera
            de slurry 2", el agua Ø25 y los cables sin torcerse ni cortarse gracias al ángulo acotado de ≤10°.
          </p>
          <div className="eq">{`R = L / (2 · sin(β/2))      L ≈ 2,3 m (tramo rígido en Ensamble 2)
β = ${MAX_STEER_TILT_DEG}°  →  R ≈ ${fmt(R, 1)} m`}</div>
          <p>
            En NABC 2027, B.I.C.H.O. describe una trayectoria en U vertical: entra por la rampa a −5°, se nivela y sube +5° al final.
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
  // Mostrar preset activo solo si la telemetría real coincide (evita mostrar un preset desfasado)
  const effectiveStageId =
    (stageId === 'neutral' && snap.pilotTiltDeg > 0.4) || (stageId && stageId !== 'neutral' && snap.pilotTiltDeg < 0.4)
      ? null
      : stageId;
  const stage = STAGES.find((s) => s.id === effectiveStageId);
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
            Director · M1 / M2
          </span>
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => store.set({ theoryOpen: true })}>
            <Icon.info /> Teoría
          </button>
        </div>
        <div className="panel-body section-gap">
          <div className="pad-wrap">
            <PolarPad
              alphaDeg={a}
              maxTiltDeg={MAX_STEER_TILT_DEG}
              kin={snap.kin}
              size={190}
              onSteer={(az, t) => {
                store.set({ activeStageId: null });
                sim.setPilotSteer(az, t);
              }}
            />
            <div className="readouts">
              <div>
                <div className="t-label">
                  Inclinación <span style={{ textTransform: 'none' }}>β</span>
                </div>
                <div className="t-num">
                  {fmt(snap.pilotTiltDeg, 1)}°<small>/ {MAX_STEER_TILT_DEG}°</small>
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
              <i style={{ background: '#EF8B01' }} /> Cuña 1 (naranjo)
            </span>
            <span>
              <i style={{ background: '#B3B6BF' }} /> Cuña 2 (aluminio)
            </span>
            <span>
              <i style={{ background: '#FFFFFF' }} /> Resultante
            </span>
          </div>

          <Slider
            label="Motor M1 · θ₁"
            labelNode={
              <>
                Motor M1 · <span style={{ textTransform: 'none' }}>θ₁</span>
              </>
            }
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
            label="Motor M2 · φ (180° = recto)"
            labelNode={
              <>
                Motor M2 · <span style={{ textTransform: 'none' }}>φ</span> (180° = recto)
              </>
            }
            value={Math.round(sim.phiTarget)}
            min={120}
            max={240}
            unit="°"
            onChange={(v) => {
              store.set({ activeStageId: null });
              sim.setRings(sim.theta1Target, v);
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
                  aria-pressed={effectiveStageId === s.id}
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
              sim.setAlpha(OBLIQUE_JOINT_DEG);
              sim.setRings(0, 180);
              store.set({ activeStageId: 'neutral', explode: 0 });
            }}>
              Restablecer
            </button>
          </div>
        </div>
      </aside>
      <div className="hint">Naranjo: Cuña 1 (M1) · aluminio: Cuña 2 (M2) · flecha naranja: hacia dónde apunta el frente</div>
      {theoryOpen && <Theory alpha={a} onClose={() => store.set({ theoryOpen: false })} />}
    </>
  );
}
