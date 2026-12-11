import * as THREE from 'three';
import {
  computeForwardKinematics,
  computeInverseKinematics,
  normalizeDeg,
  type RisleyKinematicsResult,
} from './risleyKinematics';
import { MAX_STEER_TILT_DEG, OBLIQUE_JOINT_DEG } from './machine';

/**
 * Modelo físico APROXIMADO de B.I.C.H.O. Sirve para entender relaciones (cuello de botella,
 * adherencia de la bolsa, atascos, consumo), no para dimensionar.
 *
 * Unidades internas SI salvo donde se indica. Velocidades de avance expuestas en m/min.
 */

export const LIMITS = {
  bagPsiMax: 50, // lona tipo III: ≤25 PSI nominal, ≤50 PSI arcilla dura; tope reglamentario 300 PSI
  bagPsiRule: 300,
  bagPsiWarn: 25,
  waterBarMax: 20, // lavado con agua a baja presión (6 inyectores al ras)
  rpmMax: 12, // 6 rpm nominal, 0–12 rpm bidireccional
  timeScales: [1, 10, 60, 240, 600] as const,
};

const K = {
  trackRateMax: 0.06, // m/min (nominal 30 mm/min = 0,03 m/min = 1,8 m/h)
  erodeRateNominal: 0.03, // m/min a 6 rpm (δ 5 mm/vuelta) y 6 bar de lavado
  muckCapacityMax: 0.012, // m³/min línea de slurry de 2" al 100 %
  faceArea: Math.PI * 0.25 * 0.25, // m² (Ø500)
  chamberVolume: 0.025, // m³ de contenedor de barro
  mu: 0.35, // roce bolsa–suelo (E2.1: 0,25–0,49)
  contactArea: 1.4, // m² efectivos de la bolsa contra el túnel
  crr: 0.03, // resistencia a la rodadura por presión
  bodyDrag: 2.0, // kN: peso (~600 kg) × roce
  faceBase: 3.0, // kN (R ≈ 6 kN en banco, 18 kN nominal, 32 kN rearranque)
  overpushK: 420, // kN por (m/min) de empuje por sobre el corte
  trackForceMax: 20, // kN (F_t de diseño ≈ 20 kN, 2 motores en reductores)
  steerDragK: 0.8, // kN por grado de inclinación
  lEff: 2.3, // m: tramo rígido detrás de la articulación (2,2–2,4 m en Ensamble 2)
  ringRateDrive: 14, // °/s reales de giro de los anillos al conducir
  ringRateFast: 220, // °/s en modo explicativo
  psiToKpa: 6.894757,
};

export interface Controls {
  running: boolean;
  throttle: number; // 0..1 orugas
  bagPsi: number; // 0..60
  rpm: number; // 0..60
  waterBar: number; // 0..120
  conveyor: number; // 0..1
  /** Dirección pedida en espacio del piloto: azimut (0 = derecha, 90 = arriba) e inclinación */
  steerAzimuthDeg: number;
  steerTiltDeg: number;
  timeScale: number;
}

export type Alarm = {
  id: string;
  level: 'info' | 'warn' | 'crit';
  text: string;
};

export interface Snapshot {
  t: number; // s de simulación
  distance: number; // m recorridos
  advanceRate: number; // m/min
  trackRate: number;
  erodeRate: number;
  thrustKN: number;
  gripKN: number;
  faceKN: number;
  slip: number; // 0..1
  stall: boolean;
  chamberFill: number; // 0..1
  muckProduced: number; // m³ acumulados
  powerKW: { cutter: number; pump: number; propulsion: number; muck: number; steer: number; aux: number; total: number };
  energyKWh: number;
  tempCutter: number;
  tempTracks: number;
  surfaceRisk: number; // -1 asentamiento … +1 levantamiento
  position: THREE.Vector3;
  rollDeg: number;
  pitchDeg: number;
  yawDeg: number;
  depthCrown: number;
  turnDeg: number; // desviación acumulada respecto del rumbo inicial
  maxTurnAfter5: number;
  theta1Deg: number;
  phiDeg: number;
  kin: RisleyKinematicsResult;
  pilotAzimuthDeg: number;
  pilotTiltDeg: number;
  curveRadius: number | null;
  ringsMoving: boolean;
  alarms: Alarm[];
  bottleneck: 'orugas' | 'erosion' | 'palas' | 'adherencia' | 'motores' | 'detenida';
  targetDistance: number;
  targetLateral: number;
  bagPsi: number;
}

const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _e = new THREE.Euler();
const Z = new THREE.Vector3(0, 0, 1);

/** Convierte azimut del piloto (x = derecha de la máquina) al azimut local (+X local = izquierda). */
export function pilotToLocalAzimuth(pilotAz: number) {
  return normalizeDeg(180 - pilotAz);
}
export function localToPilotAzimuth(localAz: number) {
  return normalizeDeg(180 - localAz);
}

export function pilotDirectionLabel(pilotAz: number, tilt: number): string {
  if (tilt < 0.25) return 'Recto';
  const a = normalizeDeg(pilotAz);
  if (a >= 337.5 || a < 22.5) return 'Derecha';
  if (a < 67.5) return 'Arriba · derecha';
  if (a < 112.5) return 'Arriba';
  if (a < 157.5) return 'Arriba · izquierda';
  if (a < 202.5) return 'Izquierda';
  if (a < 247.5) return 'Abajo · izquierda';
  if (a < 292.5) return 'Abajo';
  return 'Abajo · derecha';
}

/** Largo de la máquina según Ensamble 2 Copy.step: 3,536 m con pila de casing. */
export const MACHINE_LENGTH = 3.536;

const START_POS = new THREE.Vector3(0, -1.0, 0);

/** Ruta de referencia del frente: 5 m rectos, curva de 8° a la derecha (R≈11,5 m), recto hasta 30 m. */
export function nominalRoute(): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const p = START_POS.clone().add(new THREE.Vector3(0, 0, MACHINE_LENGTH));
  const dir = new THREE.Vector3(0, 0, 1);
  const R = 11.5;
  const turn = THREE.MathUtils.degToRad(8);
  let s = 0;
  let heading = 0;
  const ds = 0.25;
  while (s < 30 - 1e-6) {
    pts.push(p.clone());
    if (s >= 5 && heading < turn) heading = Math.min(turn, heading + ds / R);
    dir.set(-Math.sin(heading), 0, Math.cos(heading));
    p.addScaledVector(dir, ds);
    s += ds;
  }
  pts.push(p.clone());
  return pts;
}

const ROUTE = nominalRoute();

export const START = {
  position: START_POS,
  /** Frente de la máquina al partir. */
  front: START_POS.clone().add(new THREE.Vector3(0, 0, MACHINE_LENGTH)),
  /** Punto de llegada nominal del frente (≈30 m de ruta). */
  target: ROUTE[ROUTE.length - 1].clone(),
};

export class Simulation {
  controls: Controls = {
    running: false,
    throttle: 0.5,
    bagPsi: 20,
    rpm: 6,
    waterBar: 6,
    conveyor: 0.8,
    steerAzimuthDeg: 0,
    steerTiltDeg: 0,
    timeScale: 60,
  };

  alphaDeg = OBLIQUE_JOINT_DEG;
  /** Anillos: ángulos reales y objetivo (grados). */
  theta1 = 0;
  phi = 180;
  theta1Target = 0;
  phiTarget = 180;
  fastRings = false;

  t = 0;
  distance = 0;
  position = START.position.clone();
  quaternion = new THREE.Quaternion();
  path: THREE.Vector3[] = [START.position.clone()];
  private lastPathPush = 0;
  private startForward = new THREE.Vector3(0, 0, 1);

  chamberFill = 0;
  muckProduced = 0;
  energyKWh = 0;
  tempCutter = 22;
  tempTracks = 22;
  surfaceRisk = 0;
  maxTurnAfter5 = 0;
  rollAccum = 0;
  /** Fases de animación (para la escena). */
  cutterAngle = 0;
  trackPhase = 0; // m de eslabón recorridos
  conveyorPhase = 0;
  bagPhase = 0;
  private ringsMoving = false;
  private derate = 1;

  private snap: Snapshot;
  /** Contador que la UI puede observar para saber si la ruta cambió. */
  pathVersion = 0;

  constructor() {
    this.snap = this.buildSnapshot(0, 0, 0, 0, 0, 0, 0, false, 'detenida', {
      cutter: 0,
      pump: 0,
      propulsion: 0,
      muck: 0,
      steer: 0,
      aux: 0,
      total: 0,
    });
  }

  reset() {
    this.t = 0;
    this.distance = 0;
    this.position.copy(START.position);
    this.quaternion.identity();
    this.path = [START.position.clone()];
    this.lastPathPush = 0;
    this.chamberFill = 0;
    this.muckProduced = 0;
    this.energyKWh = 0;
    this.tempCutter = 22;
    this.tempTracks = 22;
    this.surfaceRisk = 0;
    this.maxTurnAfter5 = 0;
    this.rollAccum = 0;
    this.controls.running = false;
    this.setPilotSteer(0, 0);
    this.theta1 = this.theta1Target;
    this.phi = this.phiTarget;
    this.pathVersion++;
  }

  /** Pide una dirección en el espacio del piloto; resuelve la cinemática inversa (tope 10°). */
  setPilotSteer(azimuthDeg: number, tiltDeg: number) {
    const tilt = THREE.MathUtils.clamp(tiltDeg, 0, Math.min(this.alphaDeg * 2, MAX_STEER_TILT_DEG));
    this.controls.steerAzimuthDeg = normalizeDeg(azimuthDeg);
    this.controls.steerTiltDeg = tilt;
    const ik = computeInverseKinematics(pilotToLocalAzimuth(azimuthDeg), tilt, this.alphaDeg);
    this.theta1Target = ik.theta1Deg;
    this.phiTarget = ik.phiDeg;
  }

  /** Fija los anillos directamente (modo Dirección). */
  setRings(theta1: number, phi: number) {
    this.theta1Target = normalizeDeg(theta1);
    this.phiTarget = normalizeDeg(phi);
    const k = computeForwardKinematics(this.theta1Target, this.phiTarget, this.alphaDeg);
    this.controls.steerAzimuthDeg = localToPilotAzimuth(k.azimuthDeg);
    this.controls.steerTiltDeg = k.tiltDeg;
  }

  setAlpha(alphaDeg: number) {
    this.alphaDeg = alphaDeg;
  }

  private stepRings(dtReal: number) {
    const rate = (this.fastRings ? K.ringRateFast : K.ringRateDrive) * dtReal;
    const move = (cur: number, tgt: number) => {
      let d = ((tgt - cur + 540) % 360) - 180;
      if (Math.abs(d) <= rate) return { v: tgt, moving: Math.abs(d) > 0.01 };
      return { v: normalizeDeg(cur + Math.sign(d) * rate), moving: true };
    };
    const a = move(this.theta1, this.theta1Target);
    const b = move(this.phi, this.phiTarget);
    this.theta1 = a.v;
    this.phi = b.v;
    this.ringsMoving = a.moving || b.moving;
  }

  /**
   * Avanza la simulación. dtReal en segundos reales; la física usa dtReal × timeScale.
   * `animateOnly` mantiene las animaciones del showroom sin mover la máquina.
   */
  step(dtReal: number, opts: { advance: boolean; demoSpin?: boolean } = { advance: true }) {
    dtReal = Math.min(dtReal, 0.1);
    this.stepRings(dtReal);
    const c = this.controls;
    const run = c.running || !!opts.demoSpin;
    const kin = computeForwardKinematics(this.theta1, this.phi, this.alphaDeg);

    // Animación visual (siempre en tiempo real, escalada para que se vea)
    const rpmEff = run ? c.rpm : 0;
    this.cutterAngle += ((rpmEff / 60) * Math.PI * 2 * dtReal) * 1.0;

    if (!opts.advance) {
      if (opts.demoSpin) {
        this.trackPhase += dtReal * 0.06;
        this.conveyorPhase += dtReal * 0.12;
        this.bagPhase += dtReal * 0.03;
      }
      this.snap = this.buildSnapshot(0, 0, 0, 0, 0, 0, 0, false, 'detenida', {
        cutter: 0,
        pump: 0,
        propulsion: 0,
        muck: 0,
        steer: this.ringsMoving ? 0.15 : 0,
        aux: 0.4,
        total: this.ringsMoving ? 0.55 : 0.4,
      }, kin);
      return;
    }

    const dt = dtReal * c.timeScale; // s de simulación
    const dtMin = dt / 60;

    // ---- Tasas (m/min) ----
    const rpmF = THREE.MathUtils.clamp(c.rpm / 6, 0, 2);
    const waterF = THREE.MathUtils.clamp(c.waterBar / 6, 0, 2);
    const erodeRate = run
      ? K.erodeRateNominal * rpmF * (0.65 + 0.35 * Math.min(waterF, 1.4))
      : 0;
    const trackRate = run ? K.trackRateMax * c.throttle * this.derate : 0;

    // ---- Fuerzas (kN) ----
    const pKPa = c.bagPsi * K.psiToKpa;
    const normalKN = pKPa * K.contactArea; // kPa·m² = kN
    const gripKN = K.mu * normalKN;
    const rollingKN = K.crr * normalKN;
    const steerKN = K.steerDragK * kin.tiltDeg;
    const jam = this.chamberFill > 0.8 ? ((this.chamberFill - 0.8) / 0.2) * 70 : 0;

    let advance = 0;
    let faceKN = 0;
    if (trackRate > 0) {
      const excess = Math.max(0, trackRate - erodeRate);
      advance = Math.min(trackRate, erodeRate) + excess * 0.12;
      faceKN = K.faceBase + K.overpushK * excess + jam;
    }
    const needKN = trackRate > 0 ? faceKN + K.bodyDrag + rollingKN + steerKN : 0;
    const driveCap = K.trackForceMax * this.derate;
    let slip = 0;
    let stall = false;
    let thrustKN = needKN;
    if (trackRate > 0) {
      const cap = Math.min(gripKN, driveCap);
      if (needKN > cap) {
        const ratio = cap / needKN;
        advance *= ratio * ratio;
        thrustKN = cap;
        if (gripKN < driveCap) slip = 1 - ratio;
        else stall = true;
      }
    }
    if (this.chamberFill >= 0.999) advance = 0;

    // ---- Material ----
    const produced = advance * K.faceArea; // m³/min de suelo
    const removeCap = run ? K.muckCapacityMax * c.conveyor : 0;
    this.chamberFill = THREE.MathUtils.clamp(
      this.chamberFill + ((produced - removeCap) * dtMin) / K.chamberVolume,
      0,
      1
    );
    this.muckProduced += produced * dtMin;

    // ---- Riesgo en superficie ----
    const over = erodeRate > 0 && advance < erodeRate ? (erodeRate - advance) / erodeRate : 0;
    const heaveTarget =
      THREE.MathUtils.clamp((c.bagPsi - LIMITS.bagPsiWarn) / 15, 0, 1) +
      THREE.MathUtils.clamp((faceKN - 25) / 40, 0, 1);
    const settleTarget = run && c.waterBar > 10 ? over * Math.min(waterF, 1.3) : 0;
    const riskTarget = THREE.MathUtils.clamp(heaveTarget - settleTarget * 0.9, -1, 1);
    this.surfaceRisk += (riskTarget - this.surfaceRisk) * (1 - Math.exp(-dt / 60));

    // ---- Potencia (kW): ≈7,5 kW nominal / ≈13 kW pico (tablero 20 kW) ----
    const power = {
      cutter: run ? 3.2 * rpmF * (0.6 + 0.4 * Math.min(rpmF, 1.5)) + 0.3 : 0,
      pump: run ? 1.4 * Math.pow(waterF, 1.2) : 0,
      propulsion: run
        ? 0.3 + 1.4 * c.throttle + (thrustKN * (advance / 60)) / 0.6 + (stall ? 2.5 : 0) + slip * 1.5
        : 0,
      muck: run ? 0.3 + 1.2 * c.conveyor : 0,
      steer: this.ringsMoving ? 0.25 : 0,
      aux: 0.4,
      total: 0,
    };
    power.total = power.cutter + power.pump + power.propulsion + power.muck + power.steer + power.aux;
    this.energyKWh += (power.total * dt) / 3600;

    // ---- Temperaturas (1er orden) ----
    const tau = 240;
    const tC = 22 + (power.cutter + power.pump * 0.15) * 9;
    const tT = 22 + power.propulsion * 9 + (stall ? 40 : 0);
    this.tempCutter += (tC - this.tempCutter) * (1 - Math.exp(-dt / tau));
    this.tempTracks += (tT - this.tempTracks) * (1 - Math.exp(-dt / tau));
    this.derate = this.tempTracks > 105 ? 0.5 : this.tempTracks > 95 ? 0.8 : 1;

    // ---- Pose ----
    const ds = advance * dtMin;
    if (ds > 0) {
      const tiltRad = THREE.MathUtils.degToRad(kin.tiltDeg);
      if (tiltRad > 1e-4) {
        const R = K.lEff / (2 * Math.sin(tiltRad / 2));
        _axis.crossVectors(Z, kin.heading).normalize();
        _q.setFromAxisAngle(_axis, ds / R);
        this.quaternion.multiply(_q);
      }
      // Deriva de giro (roll) por el par del cabezal, contenida por la adherencia
      const rollRate = (0.12 * rpmF * 20) / Math.max(c.bagPsi, 3); // °/m
      const dRoll = THREE.MathUtils.degToRad(rollRate * ds);
      _q.setFromAxisAngle(Z, -dRoll);
      this.quaternion.multiply(_q);
      this.quaternion.normalize();

      _fwd.set(0, 0, 1).applyQuaternion(this.quaternion);
      this.position.addScaledVector(_fwd, ds);
      this.distance += ds;
      if (this.distance - this.lastPathPush >= 0.1) {
        this.path.push(this.position.clone());
        this.lastPathPush = this.distance;
        this.pathVersion++;
      }
    }

    // ---- Animación ligada al avance ----
    this.trackPhase += trackRate > 0 ? dtReal * (0.03 + 0.12 * c.throttle) * (1 - slip * 0.3) : 0;
    this.conveyorPhase += run ? dtReal * 0.2 * c.conveyor : 0;
    this.bagPhase += trackRate > 0 ? dtReal * 0.03 * (1 - slip) * c.throttle * 2 : 0;
    this.t += dt;

    let bottleneck: Snapshot['bottleneck'] = 'detenida';
    if (trackRate > 0) {
      if (stall) bottleneck = 'motores';
      else if (slip > 0.02) bottleneck = 'adherencia';
      else if (this.chamberFill > 0.8) bottleneck = 'palas';
      else if (erodeRate < trackRate) bottleneck = 'erosion';
      else bottleneck = 'orugas';
    }

    this.snap = this.buildSnapshot(
      advance,
      trackRate,
      erodeRate,
      thrustKN,
      gripKN,
      faceKN,
      slip,
      stall,
      bottleneck,
      power,
      kin
    );
  }

  private buildSnapshot(
    advance: number,
    trackRate: number,
    erodeRate: number,
    thrustKN: number,
    gripKN: number,
    faceKN: number,
    slip: number,
    stall: boolean,
    bottleneck: Snapshot['bottleneck'],
    power: Snapshot['powerKW'],
    kin = computeForwardKinematics(this.theta1, this.phi, this.alphaDeg)
  ): Snapshot {
    _e.setFromQuaternion(this.quaternion, 'YXZ');
    const yawDeg = THREE.MathUtils.radToDeg(_e.y);
    const pitchDeg = -THREE.MathUtils.radToDeg(_e.x);
    const rollDeg = THREE.MathUtils.radToDeg(_e.z);
    _fwd.set(0, 0, 1).applyQuaternion(this.quaternion);
    const turnDeg = THREE.MathUtils.radToDeg(_fwd.angleTo(this.startForward));
    if (this.distance > 5) this.maxTurnAfter5 = Math.max(this.maxTurnAfter5, turnDeg);

    const pilotAz = localToPilotAzimuth(kin.azimuthDeg);
    const alarms: Alarm[] = [];
    const c = this.controls;
    if (c.bagPsi > LIMITS.bagPsiWarn)
      alarms.push({ id: 'psi', level: 'warn', text: `Bolsa a ${c.bagPsi.toFixed(0)} PSI: riesgo de levantamiento` });
    if (c.bagPsi < 6 && c.running)
      alarms.push({ id: 'psi-low', level: 'warn', text: 'Bolsa con poca presión: la máquina no tiene adherencia' });
    if (slip > 0.05) alarms.push({ id: 'slip', level: 'warn', text: `Patinaje de la bolsa ${(slip * 100).toFixed(0)} %` });
    if (stall) alarms.push({ id: 'stall', level: 'crit', text: 'Orugas al límite de fuerza: motores detenidos' });
    if (this.chamberFill > 0.8)
      alarms.push({ id: 'jam', level: this.chamberFill > 0.95 ? 'crit' : 'warn', text: 'Contenedor de barro lleno: suba la bomba de slurry 2"' });
    if (this.tempTracks > 95)
      alarms.push({ id: 'temp', level: 'crit', text: `Motores de orugas a ${this.tempTracks.toFixed(0)} °C: potencia reducida` });
    if (this.surfaceRisk < -0.45)
      alarms.push({ id: 'settle', level: 'warn', text: 'Sobreexcavación: riesgo de asentamiento en superficie' });
    if (this.surfaceRisk > 0.45)
      alarms.push({ id: 'heave', level: 'warn', text: 'Presión excesiva: riesgo de levantamiento en superficie' });
    if (Math.abs(rollDeg) > 8)
      alarms.push({ id: 'roll', level: 'warn', text: `Giro del cuerpo (roll) ${rollDeg.toFixed(1)}°` });

    const crown = -(this.position.y + 0.25);
    if (crown < 0.5) alarms.push({ id: 'depth', level: 'crit', text: 'Clave del túnel a menos de 0,5 m de la superficie' });

    const front = this.position.clone().addScaledVector(_fwd, MACHINE_LENGTH);
    const toTarget = START.target.clone().sub(front);

    return {
      t: this.t,
      distance: this.distance,
      advanceRate: advance,
      trackRate,
      erodeRate,
      thrustKN,
      gripKN,
      faceKN,
      slip,
      stall,
      chamberFill: this.chamberFill,
      muckProduced: this.muckProduced,
      powerKW: power,
      energyKWh: this.energyKWh,
      tempCutter: this.tempCutter,
      tempTracks: this.tempTracks,
      surfaceRisk: this.surfaceRisk,
      position: this.position.clone(),
      rollDeg,
      pitchDeg,
      yawDeg,
      depthCrown: crown,
      turnDeg,
      maxTurnAfter5: this.maxTurnAfter5,
      theta1Deg: this.theta1,
      phiDeg: this.phi,
      kin,
      pilotAzimuthDeg: pilotAz,
      pilotTiltDeg: kin.tiltDeg,
      curveRadius:
        kin.tiltDeg > 0.2
          ? K.lEff / (2 * Math.sin(THREE.MathUtils.degToRad(kin.tiltDeg) / 2))
          : null,
      ringsMoving: this.ringsMoving,
      alarms,
      bottleneck,
      targetDistance: toTarget.length(),
      targetLateral: Math.hypot(toTarget.x, toTarget.y),
      bagPsi: c.bagPsi,
    };
  }

  get snapshot(): Snapshot {
    return this.snap;
  }

  telemetryJson(): string {
    const s = this.snap;
    return JSON.stringify(
      {
        team: 'Tunnel LAB',
        machine: 'B.I.C.H.O.',
        sim_time_s: Math.round(s.t),
        position_m: {
          x: +(-s.position.x).toFixed(3),
          y: +s.position.z.toFixed(3),
          z: +s.position.y.toFixed(3),
        },
        orientation_deg: {
          roll: +s.rollDeg.toFixed(2),
          pitch: +s.pitchDeg.toFixed(2),
          yaw: +(-s.yawDeg).toFixed(2),
        },
        distance_m: +s.distance.toFixed(2),
        advance_m_min: +s.advanceRate.toFixed(3),
        bag_psi: +s.bagPsi.toFixed(1),
        state: this.controls.running ? 'EXCAVATING' : 'IDLE',
      },
      null,
      2
    );
  }
}
