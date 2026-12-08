import { useState } from 'react';
import { MAX_STEER_TILT_DEG } from '../sim/machine';
import { sim } from '../sim/instance';
import { LIMITS, pilotDirectionLabel } from '../sim/physics';
import { store, useUi, type DriveCamera } from '../state/store';
import { fmt, Icon, Seg, SegBar, Slider, useSnapshot } from './common';
import type { Snapshot } from '../sim/physics';
import { PolarPad } from './PolarPad';

const BOTTLENECK: Record<string, string> = {
  orugas: 'Limita: velocidad de orugas',
  erosion: 'Limita: corte del cabezal',
  palas: 'Limita: bomba de slurry 2"',
  adherencia: 'Limita: adherencia de la bolsa',
  motores: 'Limita: fuerza de los motores',
  detenida: 'Máquina detenida',
};

const CAMS: { value: DriveCamera; label: string }[] = [
  { value: 'persecucion', label: 'Seguir' },
  { value: 'frente', label: 'Frente' },
  { value: 'seccion', label: 'Sección' },
  { value: 'superficie', label: 'Superficie' },
];

function hhmm(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function Mission({ snap, showJson, setShowJson }: { snap: Snapshot; showJson: boolean; setShowJson: (f: (v: boolean) => boolean) => void }) {
  const curveOk = snap.maxTurnAfter5 >= 5;
  const crownOk = snap.depthCrown >= 0.5;
  const arrived = snap.distance >= 29.5;
  const arriveOk = arrived && snap.targetDistance < 0.5;
  return (
    <>
      <div className="panel-head">
        <span className="sq" />
        <span className="t-label">Referencia NABC 2027</span>
        <span className="t-label" style={{ marginLeft: 'auto' }}>
          T+ {hhmm(snap.t)}
        </span>
      </div>
      <div className="panel-body">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span className="t-num" style={{ fontSize: 40, color: 'var(--white)', lineHeight: 1 }}>
              {fmt(snap.distance, 2)}
          </span>
          <span className="t-label">/ 30 m</span>
        </div>
        <div className="prog" aria-hidden="true">
            {Array.from({ length: 30 }, (_, i) => (
            <i key={i} className={i < Math.floor(snap.distance) ? 'on' : ''} />
            ))}
        </div>
        <div className="check">
          <span className={`sq${curveOk ? '' : ' off'}`} />
            Curva ≥ 5° después de 5 m
          <span className={`st ${curveOk ? 'ok' : 'pending'}`}>{fmt(snap.maxTurnAfter5, 1)}°</span>
        </div>
        <div className="check">
          <span className={`sq${crownOk ? '' : ' off'}`} />
            Clave a más de 0,5 m
          <span className={`st ${crownOk ? 'ok' : 'pending'}`}>{fmt(snap.depthCrown, 2)} m</span>
        </div>
        <div className="check">
          <span className={`sq${arriveOk ? '' : ' off'}`} />
            Llegada a menos de 0,5 m
          <span className={`st ${arriveOk ? 'ok' : 'pending'}`}>{fmt(snap.targetDistance, 2)} m</span>
        </div>
        <div className="t-label" style={{ marginTop: 12 }}>
            Estado 6DOF
        </div>
        <div className="six">
            {[
              ['X', -snap.position.x, 'm'],
              ['Y', snap.position.z, 'm'],
              ['Z', snap.position.y, 'm'],
              ['Roll', snap.rollDeg, '°'],
              ['Pitch', snap.pitchDeg, '°'],
              ['Yaw', -snap.yawDeg, '°'],
            ].map(([k, v, u]) => (
            <div key={k as string}>
              <div className="t-label">{k}</div>
              <div className="t-num">
                  {fmt(v as number, 2)}
                <small style={{ fontSize: 11, color: 'var(--text-2)', marginLeft: 2 }}>{u}</small>
              </div>
            </div>
            ))}
        </div>
        <button type="button" className="btn sm block" style={{ marginTop: 12 }} onClick={() => setShowJson((v) => !v)}>
            {showJson ? 'Ocultar' : 'Ver'} telemetría JSON
        </button>
          {showJson && <pre className="json">{sim.telemetryJson()}</pre>}
      </div>
    </>
  );
}

export function DrivePanel() {
  const snap = useSnapshot(12);
  const cam = useUi((s) => s.driveCamera);
  const [collapsed, setCollapsed] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const c = sim.controls;
  const set = (patch: Partial<typeof c>) => Object.assign(sim.controls, patch);

  const surface =
    snap.surfaceRisk < -0.25 ? 'Asentamiento' : snap.surfaceRisk > 0.25 ? 'Levantamiento' : 'Estable';
  return (
    <>
      {/* Alarmas + cámaras */}
      <div className="alarms">
        <div className="camsel">
          <Seg label="Cámara" options={CAMS} value={cam} onChange={(v) => store.set({ driveCamera: v })} />
        </div>
        {snap.alarms.slice(0, 4).map((a) => (
          <div key={a.id} className={`alarm ${a.level}`} role="status">
            <span className="sq" style={{ background: a.level === 'crit' ? 'var(--crit)' : 'var(--orange)', marginTop: 5 }} />
            {a.text}
          </div>
        ))}
      </div>

      {/* Misión y telemetría */}
      <aside className="mission panel desk-only" aria-label="Misión y telemetría">
        <Mission snap={snap} showJson={showJson} setShowJson={setShowJson} />
      </aside>

      {/* Cabina */}
      <div className={`cockpit panel sheet${collapsed ? ' collapsed' : ''}`}>
        <button type="button" className="sheet-toggle" onClick={() => setCollapsed((v) => !v)}>
          <span>
            {c.running ? 'Excavando' : 'Detenida'} · {fmt(snap.advanceRate * 100, 1)} cm/min · {fmt(snap.distance, 1)} m
          </span>
          <Icon.chevron up={collapsed} />
        </button>

        <section aria-label="Dirección">
          <div className="t-label" style={{ marginBottom: 10 }}>
            Director · mando polar M1/M2
          </div>
          <div className="pad-wrap">
            <PolarPad
              alphaDeg={sim.alphaDeg}
              maxTiltDeg={MAX_STEER_TILT_DEG}
              kin={snap.kin}
              size={150}
              target={{ azimuthDeg: c.steerAzimuthDeg, tiltDeg: c.steerTiltDeg }}
              onSteer={(az, t) => sim.setPilotSteer(az, t)}
            />
            <div className="readouts">
              <div>
                <div className="t-label">{pilotDirectionLabel(snap.pilotAzimuthDeg, snap.pilotTiltDeg)}</div>
                <div className="t-num">
                  {fmt(snap.pilotTiltDeg, 1)}°<small>/ {MAX_STEER_TILT_DEG}°</small>
                </div>
              </div>
              <div>
                <div className="t-label">Radio de curva</div>
                <div className="t-num" style={{ fontSize: 18 }}>
                  {snap.curveRadius ? `${fmt(snap.curveRadius, 1)} m` : 'Recto'}
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                θ₁ {fmt(snap.theta1Deg, 0)}° · φ {fmt(snap.phiDeg, 0)}°{snap.ringsMoving ? ' · girando' : ''}
              </div>
              <button type="button" className="btn sm" onClick={() => sim.setPilotSteer(0, 0)}>
                Centrar (X)
              </button>
            </div>
          </div>
        </section>

        <section className="gauges-sec" aria-label="Instrumentos">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <span className="bottleneck">
              <span className="sq" />
              {BOTTLENECK[snap.bottleneck]}
            </span>
          </div>
          <div className="gauges">
            <div className="gauge">
              <div className="t-label">Avance</div>
              <div className="num">
                {fmt(snap.advanceRate * 100, 1)}
                <small>cm/min</small>
              </div>
              <SegBar value={snap.advanceRate / 0.06} />
              <div className="sub">Corte {fmt(snap.erodeRate * 100, 1)} · orugas {fmt(snap.trackRate * 100, 1)}</div>
            </div>
            <div className="gauge">
              <div className="t-label">Empuje / adherencia</div>
              <div className="num">
                {fmt(snap.thrustKN, 1)}
                <small>kN</small>
              </div>
              <SegBar value={snap.gripKN > 0 ? snap.thrustKN / snap.gripKN : 0} hot={0.7} crit={0.95} />
              <div className="sub">
                Adherencia {fmt(snap.gripKN, 0)} kN{snap.slip > 0.02 ? ` · patina ${fmt(snap.slip * 100, 0)} %` : ''}
              </div>
            </div>
            <div className="gauge">
              <div className="t-label">Potencia</div>
              <div className="num">
                {fmt(snap.powerKW.total, 1)}
                <small>kW</small>
              </div>
              <SegBar value={snap.powerKW.total / 20} hot={0.75} crit={0.95} />
              <div className="sub">
                Bomba {fmt(snap.powerKW.pump, 1)} · {fmt(snap.energyKWh, 2)} kWh
              </div>
            </div>
            <div className="gauge">
              <div className="t-label">Contenedor de barro</div>
              <div className="num">
                {fmt(snap.chamberFill * 100, 0)}
                <small>%</small>
              </div>
              <SegBar value={snap.chamberFill} hot={0.6} crit={0.8} />
              <div className="sub">Slurry retirado {fmt(snap.muckProduced, 3)} m³</div>
            </div>
            <div className="gauge">
              <div className="t-label">Motores orugas</div>
              <div className="num">
                {fmt(snap.tempTracks, 0)}
                <small>°C</small>
              </div>
              <SegBar value={(snap.tempTracks - 20) / 100} hot={0.7} crit={0.82} />
              <div className="sub">Cabezal {fmt(snap.tempCutter, 0)} °C</div>
            </div>
            <div className="gauge">
              <div className="t-label">Superficie</div>
              <div className="num" style={{ fontSize: 24 }}>
                {surface}
              </div>
              <SegBar value={Math.abs(snap.surfaceRisk)} hot={0.3} crit={0.6} />
              <div className="sub">Roll {fmt(snap.rollDeg, 1)}° · pitch {fmt(snap.pitchDeg, 1)}°</div>
            </div>
          </div>
        </section>

        <section className="mob-only" aria-label="Misión">
          <Mission snap={snap} showJson={showJson} setShowJson={setShowJson} />
        </section>

        <section aria-label="Mandos">
          <div className="controls-grid">
            <Slider label="Orugas" value={Math.round(c.throttle * 100)} min={0} max={100} unit="%" onChange={(v) => set({ throttle: v / 100 })} />
            <Slider
              label="Presión bolsa"
              value={c.bagPsi}
              min={0}
              max={LIMITS.bagPsiMax}
              unit="PSI"
              onChange={(v) => set({ bagPsi: v })}
            />
            <Slider label="Giro cabezal" value={c.rpm} min={0} max={LIMITS.rpmMax} unit="RPM" onChange={(v) => set({ rpm: v })} />
            <Slider label="Lavado agua" value={c.waterBar} min={0} max={LIMITS.waterBarMax} unit="BAR" onChange={(v) => set({ waterBar: v })} />
            <Slider label='Bomba slurry 2"' value={Math.round(c.conveyor * 100)} min={0} max={100} unit="%" onChange={(v) => set({ conveyor: v / 100 })} />
            <div className="slider">
              <span className="t-label">Velocidad de simulación</span>
              <span className="val">×{c.timeScale}</span>
              <div style={{ gridColumn: '1 / -1' }}>
                <Seg
                  label="Velocidad de simulación"
                  options={LIMITS.timeScales.map((t) => ({ value: t, label: `×${t}` }))}
                  value={c.timeScale}
                  onChange={(v) => set({ timeScale: v })}
                />
              </div>
            </div>
          </div>
          <div className="run-row">
            <button type="button" className={`btn ${c.running ? 'danger' : 'primary'}`} onClick={() => set({ running: !c.running })}>
              {c.running ? 'Detener' : 'Excavar'}
            </button>
            <button type="button" className="btn" onClick={() => sim.reset()}>
              Reiniciar
            </button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 8 }}>
            SPEC-bicho-final (Ensamble 2): bolsa lona tipo III ≤25 PSI nominal (≤{LIMITS.bagPsiMax} PSI arcilla dura; tope NABC {LIMITS.bagPsiRule} PSI).
          </div>
        </section>
      </div>
    </>
  );
}
