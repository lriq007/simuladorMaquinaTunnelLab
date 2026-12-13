import * as THREE from 'three';
import type { MaterialFactory } from '../materials';
import { LAYOUT, OBLIQUE_JOINT_DEG } from '../../sim/machine';
import { createBeveledWedgeGeometry } from '../wedgeGeometry';
import { anchor, cylZ, gearTeeth, ringZ, shadowed } from './util';

/**
 * Dirección por anillos en cuña (Risley).
 * Cadena: base fija → Cuña 1 (gira θ₁) → plano inclinado α → Cuña 2 (gira φ) → plano α → frente.
 * Igual que la cinemática exacta Q = Rz(θ₁)·Ry(α)·Rz(φ)·Ry(α).
 */
export interface SteeringBuild {
  group: THREE.Group; // en z = inicio de la base
  wedge1Pivot: THREE.Group;
  wedge1FrontMount: THREE.Group;
  wedge2Pivot: THREE.Group;
  wedge2FrontMount: THREE.Group;
  /** Contra-rotación del frente para que no gire sobre su eje (roll). */
  frontRoll: THREE.Group;
  wedge1Mesh: THREE.Mesh;
  wedge2Mesh: THREE.Mesh;
  pinion1: THREE.Object3D;
  pinion2: THREE.Object3D;
  anchor: THREE.Object3D;
  apply(theta1Deg: number, phiDeg: number, alphaDeg: number, gap: number): void;
  dispose(): void;
}

export function buildSteering(f: MaterialFactory): SteeringBuild {
  const R = LAYOUT.bodyRadius;
  const baseLen = LAYOUT.steeringBase.z1 - LAYOUT.steeringBase.z0;
  const W1 = LAYOUT.wedge1Length;
  const W2 = LAYOUT.wedge2Length;

  const group = new THREE.Group();
  group.name = 'steering';
  group.position.z = LAYOUT.steeringBase.z0;

  // Base fija con collar graduado
  const gunmetal = f.make('gunmetal');
  const base = new THREE.Mesh(cylZ(R, R, baseLen * 0.7, 96), f.make('paintNavy'));
  group.add(base);
  const collar = new THREE.Mesh(cylZ(R + 0.002, R + 0.002, baseLen * 0.3, 128, true), f.make('degree'));
  collar.position.z = baseLen * 0.7;
  group.add(collar);
  // Motores de los anillos (montados en la base)
  const motorMat = f.make('aluminum');
  const m1 = new THREE.Mesh(cylZ(0.022, 0.022, 0.07, 24), motorMat);
  m1.position.set(0.16, 0.1, 0.02);
  const m2 = m1.clone();
  m2.position.set(-0.16, -0.1, 0.02);
  group.add(m1, m2);

  // ---- Cuña 1 ----
  const wedge1Pivot = new THREE.Group();
  wedge1Pivot.position.z = baseLen;
  group.add(wedge1Pivot);
  const wallMat1 = f.make('paintOrange');
  const capMat = gunmetal;
  const faceMat1 = f.make('chrome');
  let alphaBuilt = OBLIQUE_JOINT_DEG;
  const wedge1Mesh = new THREE.Mesh(
    createBeveledWedgeGeometry(R, W1, THREE.MathUtils.degToRad(alphaBuilt), 128),
    [wallMat1, capMat, faceMat1]
  );
  wedge1Pivot.add(wedge1Mesh);
  // Corona interna (la mueve el piñón 1)
  const teeth1 = gearTeeth(R - 0.03, 96, [0.006, 0.008, 0.02], f.make('copper'), 0.02, false);
  wedge1Pivot.add(teeth1);
  // Flecha índice
  const arrowGeo = new THREE.ConeGeometry(0.014, 0.03, 3);
  const idx1 = new THREE.Mesh(arrowGeo, f.make('paintNavy'));
  idx1.position.set(R + 0.003, 0, 0.05);
  wedge1Pivot.add(idx1);
  const wedge1FrontMount = new THREE.Group();
  wedge1Pivot.add(wedge1FrontMount);

  // Rodamiento entre cuñas
  const bearing = new THREE.Mesh(ringZ(R + 0.003, R - 0.02, 0.008), f.make('chrome'));
  bearing.position.z = -0.004;
  wedge1FrontMount.add(bearing);

  // ---- Cuña 2 ----
  const wedge2Pivot = new THREE.Group();
  wedge1FrontMount.add(wedge2Pivot);
  const wallMat2 = f.make('aluminum');
  const wedge2Mesh = new THREE.Mesh(
    createBeveledWedgeGeometry(R - 0.001, W2, THREE.MathUtils.degToRad(alphaBuilt), 128),
    [wallMat2, capMat, faceMat1]
  );
  wedge2Pivot.add(wedge2Mesh);
  const teeth2 = gearTeeth(R - 0.03, 96, [0.006, 0.008, 0.02], f.make('copper'), 0.02, false);
  wedge2Pivot.add(teeth2);
  const idx2 = new THREE.Mesh(arrowGeo, f.make('paintNavy'));
  idx2.position.set(R + 0.003, 0, 0.05);
  wedge2Pivot.add(idx2);
  // Línea divisoria oscura (como en el render)
  const groove = new THREE.Mesh(cylZ(R + 0.0008, R + 0.0008, 0.006, 128, true), gunmetal);
  groove.position.z = 0.09;
  wedge2Pivot.add(groove);
  const groove1 = groove.clone();
  wedge1Pivot.add(groove1);

  const wedge2FrontMount = new THREE.Group();
  wedge2Pivot.add(wedge2FrontMount);
  const bearing2 = bearing.clone();
  wedge2FrontMount.add(bearing2);

  const frontRoll = new THREE.Group();
  wedge2FrontMount.add(frontRoll);

  // Piñones (giran con los anillos, para mostrar el accionamiento)
  const pinion1 = gearTeeth(0.02, 12, [0.005, 0.006, 0.018], f.make('copper'), 0.0);
  pinion1.position.set(0.16, 0.1, baseLen + 0.02);
  const pinion2 = gearTeeth(0.02, 12, [0.005, 0.006, 0.018], f.make('copper'), 0.0);
  pinion2.position.set(-0.16, -0.1, baseLen + 0.02);
  group.add(pinion1, pinion2);

  shadowed(group);
  const a = anchor('direccion', 0, 0.34, 0.45);
  group.add(a);

  const apply = (theta1Deg: number, phiDeg: number, alphaDeg: number, gap: number) => {
    if (Math.abs(alphaDeg - alphaBuilt) > 0.01) {
      alphaBuilt = alphaDeg;
      const ar = THREE.MathUtils.degToRad(alphaDeg);
      wedge1Mesh.geometry.dispose();
      wedge2Mesh.geometry.dispose();
      wedge1Mesh.geometry = createBeveledWedgeGeometry(R, W1, ar, 128);
      wedge2Mesh.geometry = createBeveledWedgeGeometry(R - 0.001, W2, ar, 128);
    }
    const t1 = THREE.MathUtils.degToRad(theta1Deg);
    // ψ = φ - 180°: en pose neutra (φ = 180°), ψ = 0° y la junta oblicua de 10° queda recta y concéntrica.
    // Cadena exacta: Rz(θ₁) · Ry(-α) · Rz(ψ) · Ry(+α).
    // M2 gira alrededor de la normal exacta de la junta oblicua (z = 2.671 m) y el cabezal va apernado
    // rígidamente a su brida plana delantera (z = 2.871 m) sin desplazamiento lateral ni excentricidad.
    const psi = THREE.MathUtils.degToRad(phiDeg - 180);
    const al = THREE.MathUtils.degToRad(alphaDeg);
    wedge1Pivot.position.z = baseLen + gap * 0.85;
    wedge1Pivot.rotation.set(0, 0, t1);
    wedge1FrontMount.position.set(0, 0, W1 + gap);
    wedge1FrontMount.rotation.set(0, -al, 0);
    wedge2Pivot.rotation.set(0, 0, psi);
    wedge2FrontMount.position.set(0, 0, 0);
    wedge2FrontMount.rotation.set(0, al, 0);
    frontRoll.position.set(0, 0, W2 + gap * 0.9);
    frontRoll.rotation.set(0, 0, 0);
    pinion1.rotation.z = -t1 * ((R - 0.03) / 0.02);
    pinion2.rotation.z = -psi * ((R - 0.03) / 0.02);
  };

  return {
    group,
    wedge1Pivot,
    wedge1FrontMount,
    wedge2Pivot,
    wedge2FrontMount,
    frontRoll,
    wedge1Mesh,
    wedge2Mesh,
    pinion1,
    pinion2,
    anchor: a,
    apply,
    dispose: () => {
      wedge1Mesh.geometry.dispose();
      wedge2Mesh.geometry.dispose();
    },
  };
}
