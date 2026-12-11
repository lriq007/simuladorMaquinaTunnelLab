import * as THREE from 'three';

export interface RisleyState {
  /** Rotation of Wedge 1 around reference Z axis (degrees, 0-360) */
  theta1Deg: number;
  /** Relative rotation of Wedge 2 around Wedge 1's tilted normal (degrees, 0-360) */
  phiDeg: number;
  /** Internal bevel angle of each wedge (degrees, 3-12) */
  alphaDeg: number;
}

export interface RisleyKinematicsResult {
  /** Normalized 3D normal of Wedge 1 front face in world space */
  n1: THREE.Vector3;
  /** Normalized 3D final heading vector of Cutterhead in world space */
  heading: THREE.Vector3;
  /** Net deflection / tilt angle delta from reference Z axis (degrees) */
  tiltDeg: number;
  /** Azimuth direction Psi of the net tilt in XY plane (degrees, 0-360) */
  azimuthDeg: number;
  /** Effective absolute rotation angle theta2 = theta1 + phi (degrees, 0-360) */
  theta2Deg: number;
  /** 2D polar vector of Wedge 1 in tilt space (degrees) */
  v1: { x: number; y: number };
  /** 2D polar vector of Wedge 2 in tilt space (degrees, tip-to-tail yields R) */
  v2: { x: number; y: number };
  /** 2D resultant polar vector R = v1 + v2 in tilt space (degrees) */
  resultant: { x: number; y: number };
  /** Estimated tunnel curve radius in meters for a 6m steering shield baseline */
  curveRadiusMeters: number | null;
  /** Directional quadrant label in Spanish */
  directionLabel: string;
}

export function normalizeDeg(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function getDirectionLabel(azimuthDeg: number, tiltDeg: number): string {
  if (tiltDeg < 0.25) return 'Avance recto (eje neutro)';
  const a = normalizeDeg(azimuthDeg);
  if (a >= 337.5 || a < 22.5) return 'Derecha (+X)';
  if (a < 67.5) return 'Arriba-Derecha';
  if (a < 112.5) return 'Arriba (+Y)';
  if (a < 157.5) return 'Arriba-Izquierda';
  if (a < 202.5) return 'Izquierda (-X)';
  if (a < 247.5) return 'Abajo-Izquierda';
  if (a < 292.5) return 'Abajo (-Y)';
  return 'Abajo-Derecha';
}

/**
 * Exact 3D forward kinematics for two sequential beveled wedges:
 * Q1 = Rz(theta1) * Ry(alpha)
 * Q2 = Q1 * Rz(phi) * Ry(alpha)
 */
export function computeForwardKinematics(
  theta1Deg: number,
  phiDeg: number,
  alphaDeg: number
): RisleyKinematicsResult {
  const theta1 = THREE.MathUtils.degToRad(theta1Deg);
  const phi = THREE.MathUtils.degToRad(phiDeg);
  const alpha = THREE.MathUtils.degToRad(alphaDeg);

  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);

  // n1 = Rz(theta1) * Ry(-alpha) * (0,0,1) — coincide con la junta oblicua del STEP en pose neutra vertical
  const n1 = new THREE.Vector3(
    -sinA * Math.cos(theta1),
    -sinA * Math.sin(theta1),
    cosA
  ).normalize();

  // Before Rz(theta1), heading in Wedge 1 rotated frame: Ry(-alpha) * Rz(phi) * Ry(-alpha) * (0,0,1)
  const localX = -sinA * cosA * (Math.cos(phi) + 1);
  const localY = -sinA * Math.sin(phi);
  const localZ = cosA * cosA - sinA * sinA * Math.cos(phi);

  const cosT1 = Math.cos(theta1);
  const sinT1 = Math.sin(theta1);

  const heading = new THREE.Vector3(
    localX * cosT1 - localY * sinT1,
    localX * sinT1 + localY * cosT1,
    localZ
  ).normalize();

  const clampedZ = THREE.MathUtils.clamp(heading.z, -1, 1);
  const tiltRad = Math.acos(clampedZ);
  const tiltDeg = THREE.MathUtils.radToDeg(tiltRad);

  let azimuthDeg = 0;
  if (tiltDeg > 0.001) {
    azimuthDeg = normalizeDeg(THREE.MathUtils.radToDeg(Math.atan2(heading.y, heading.x)));
  } else {
    azimuthDeg = normalizeDeg(theta1Deg + phiDeg * 0.5);
  }

  const theta2Deg = normalizeDeg(theta1Deg + phiDeg);

  const v1 = {
    x: -alphaDeg * Math.cos(theta1),
    y: -alphaDeg * Math.sin(theta1),
  };

  const azRad = THREE.MathUtils.degToRad(azimuthDeg);
  const resultant = {
    x: tiltDeg * Math.cos(azRad),
    y: tiltDeg * Math.sin(azRad),
  };

  const v2 = {
    x: resultant.x - v1.x,
    y: resultant.y - v1.y,
  };

  // Approximate horizontal/spatial turning radius R_c = L_joint / (2 * sin(delta / 2))
  // using a representative 4.2m articulated shield length
  const shieldLengthM = 4.2;
  const curveRadiusMeters =
    tiltRad > 0.004 ? shieldLengthM / (2 * Math.sin(tiltRad * 0.5)) : null;

  return {
    n1,
    heading,
    tiltDeg,
    azimuthDeg,
    theta2Deg,
    v1,
    v2,
    resultant,
    curveRadiusMeters,
    directionLabel: getDirectionLabel(azimuthDeg, tiltDeg),
  };
}

/**
 * Exact analytical inverse kinematics:
 * Given desired steering azimuth (Psi) and tilt (delta in [0, 2*alpha]),
 * computes exact (theta1Deg, phiDeg).
 */
export function computeInverseKinematics(
  targetAzimuthDeg: number,
  targetTiltDeg: number,
  alphaDeg: number,
  branch: 1 | -1 = 1
): { theta1Deg: number; phiDeg: number } {
  const maxTilt = 2 * alphaDeg;
  const clampedTilt = THREE.MathUtils.clamp(targetTiltDeg, 0, maxTilt);
  if (clampedTilt < 1e-4) {
    return { theta1Deg: 0, phiDeg: 180 };
  }

  const alpha = THREE.MathUtils.degToRad(alphaDeg);
  const delta = THREE.MathUtils.degToRad(clampedTilt);

  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);

  let phiRad = Math.PI;
  if (sinA > 1e-6) {
    const cosPhi = THREE.MathUtils.clamp(
      (cosA * cosA - Math.cos(delta)) / (sinA * sinA),
      -1,
      1
    );
    phiRad = branch * Math.acos(cosPhi);
  }

  const betaRad = Math.atan2(
    -sinA * Math.sin(phiRad),
    -sinA * cosA * (1 + Math.cos(phiRad))
  );

  const phiDeg = normalizeDeg(THREE.MathUtils.radToDeg(phiRad));
  const theta1Deg = normalizeDeg(
    targetAzimuthDeg - THREE.MathUtils.radToDeg(betaRad)
  );

  return { theta1Deg, phiDeg };
}

export interface GuidedStage {
  id: string;
  label: string;
  theta1Deg: number;
  phiDeg: number;
  summary: string;
}

export const GUIDED_STAGES: GuidedStage[] = [
  {
    id: 'neutral',
    label: '1. Recto (180°)',
    theta1Deg: 0,
    phiDeg: 180,
    summary:
      'Las cuñas están opuestas (φ = 180°). La inclinación de la Cuña 1 se cancela con la Cuña 2 y la tuneladora perfora en línea recta (δ = 0°).',
  },
  {
    id: 'rotate-w1',
    label: '2. Gira Cuña 1',
    theta1Deg: 90,
    phiDeg: 90,
    summary:
      'Al girar la Cuña 1 (θ₁ = 90°), inclina el plano de acople hacia arriba y arrastra consigo a la Cuña 2 para generar un desvío intermedio.',
  },
  {
    id: 'max-tilt',
    label: '3. Máx. Inclinación',
    theta1Deg: 45,
    phiDeg: 0,
    summary:
      'Ambas cuñas están alineadas (φ = 0°): sus biseles se suman alcanzando la deflexión máxima (δ = 2α) en la dirección marcada por θ₁.',
  },
  {
    id: 'left-steer',
    label: '4. Giro Izquierda',
    theta1Deg: 145,
    phiDeg: 70,
    summary:
      'Ajustando θ₁ y φ de forma coordinada, dos simples giros rotatorios dirigen la cabeza cortadora hacia la izquierda sin pistones hidráulicos laterales.',
  },
];
