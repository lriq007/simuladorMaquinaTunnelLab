import * as THREE from 'three';
import type { MaterialFactory } from '../materials';
import { LAYOUT } from '../../sim/machine';
import { anchor, cylZ, ringZ, shadowed } from './util';

// ---------------------------------------------------------------------------
// Reductor de fricción: disco con ≈60 rodillos
// ---------------------------------------------------------------------------
export interface ReductorBuild {
  group: THREE.Group;
  anchor: THREE.Object3D;
  update(bagPhase: number): void;
}

export function buildReductor(f: MaterialFactory): ReductorBuild {
  const { z0, z1 } = LAYOUT.reductor;
  const group = new THREE.Group();
  group.name = 'reductor';
  group.position.z = z0;
  const len = z1 - z0;
  const disc = new THREE.Mesh(ringZ(LAYOUT.cutRadius - 0.004, 0.09, len * 0.6), f.make('gunmetal'));
  disc.position.z = len * 0.4;
  group.add(disc);
  const lip = new THREE.Mesh(cylZ(LAYOUT.cutRadius - 0.002, LAYOUT.cutRadius - 0.002, 0.008, 96, true), f.make('paintOrange'));
  lip.position.z = len * 0.4 + 0.012;
  group.add(lip);

  const COUNT = 60;
  const rollerGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 0.024, 14);
  // eje del rodillo tangencial: el cilindro (eje Y) queda tangente al círculo
  const rollers = new THREE.InstancedMesh(rollerGeo, f.make('chrome'), COUNT);
  group.add(rollers);
  const rows = [0.205, 0.232];
  const d = new THREE.Object3D();
  const update = (bagPhase: number) => {
    let i = 0;
    for (let k = 0; k < COUNT; k++) {
      const row = k % 2;
      const a = ((k - row) / COUNT) * Math.PI * 2 + row * (Math.PI / COUNT);
      const r = rows[row];
      d.position.set(Math.cos(a) * r, Math.sin(a) * r, len * 0.4 - 0.008);
      d.rotation.set(0, 0, a);
      d.rotateY(bagPhase * 40);
      d.updateMatrix();
      rollers.setMatrixAt(i++, d.matrix);
    }
    rollers.instanceMatrix.needsUpdate = true;
  };
  update(0);
  shadowed(group);
  const a = anchor('reductor', 0, LAYOUT.cutRadius + 0.05, len * 0.5);
  group.add(a);
  return { group, anchor: a, update };
}

// ---------------------------------------------------------------------------
// Casing y soporte trasero
// ---------------------------------------------------------------------------
export interface RearBuild {
  group: THREE.Group;
  anchor: THREE.Object3D;
}

export function buildRear(f: MaterialFactory): RearBuild {
  const { z0, z1 } = LAYOUT.rear;
  const len = z1 - z0;
  const rIn = LAYOUT.innerRadius;
  const group = new THREE.Group();
  group.name = 'rear';
  group.position.z = z0;

  const can = new THREE.Mesh(cylZ(rIn, rIn, len, 96, true), f.make('paintNavy', { shell: true }));
  group.add(can);
  const flangeMat = f.make('chrome');
  const f1 = new THREE.Mesh(ringZ(rIn + 0.012, rIn - 0.006, 0.012), flangeMat);
  const f2 = f1.clone();
  f2.position.z = len - 0.012;
  group.add(f1, f2);
  // Tapa trasera con aberturas
  const capShape = new THREE.Shape();
  capShape.absarc(0, 0, rIn - 0.002, 0, Math.PI * 2, false);
  const hole1 = new THREE.Path();
  hole1.moveTo(-0.035, -0.155);
  hole1.lineTo(0.035, -0.155);
  hole1.lineTo(0.035, -0.088);
  hole1.lineTo(-0.035, -0.088);
  hole1.lineTo(-0.035, -0.155);
  capShape.holes.push(hole1);
  const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 0.012, bevelEnabled: false, curveSegments: 64 });
  const cap = new THREE.Mesh(capGeo, f.make('gunmetal'));
  group.add(cap);
  // Logo: banda naranja trasera
  const band = new THREE.Mesh(cylZ(rIn + 0.001, rIn + 0.001, 0.03, 96, true), f.make('paintOrange', { shell: true }));
  band.position.z = len * 0.45;
  group.add(band);

  // Umbilical: 3 líneas de servicio saliendo hacia atrás
  const cableMat = f.make('rubber');
  const offsets: [number, number, number][] = [
    [0.09, 0.07, 0.016],
    [-0.09, 0.07, 0.016],
    [0, 0.12, 0.012],
  ];
  for (const [x, y, r] of offsets) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, y, 0.01),
      new THREE.Vector3(x, y, -0.1),
      new THREE.Vector3(x * 1.3, y - 0.05, -0.28),
      new THREE.Vector3(x * 1.5, y - 0.18, -0.45),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 12), cableMat);
    group.add(tube);
    const gland = new THREE.Mesh(cylZ(r + 0.006, r + 0.006, 0.02, 16), f.make('chrome'));
    gland.position.set(x, y, -0.008);
    group.add(gland);
  }

  shadowed(group);
  const a = anchor('casing', 0, LAYOUT.bodyRadius + 0.06, len * 0.5);
  group.add(a);
  return { group, anchor: a };
}

// ---------------------------------------------------------------------------
// Extracción de material: palas sobre cadena y poleas
// ---------------------------------------------------------------------------
export interface MuckBuild {
  group: THREE.Group;
  anchor: THREE.Object3D;
  update(phase: number, loaded: number): void;
}

export function buildMuck(f: MaterialFactory): MuckBuild {
  const group = new THREE.Group();
  group.name = 'muck';
  const PR = 0.024; // radio de polea
  const yC = -0.1215;
  const zFront = LAYOUT.propulsor.z1 - 0.03;
  const zRear = -0.24;
  const straight = zFront - zRear;
  const loop = 2 * straight + 2 * Math.PI * PR;
  const COUNT = 72;

  // Canal (bandeja) inferior
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.004, straight + 0.04), f.make('aluminum'));
  tray.position.set(0, yC - PR - 0.008, zRear + straight / 2);
  group.add(tray);
  // Cadenas laterales
  const chainMat = f.make('gunmetal');
  for (const x of [-0.03, 0.03]) {
    for (const yy of [yC + PR, yC - PR]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, straight), chainMat);
      c.position.set(x, yy, zRear + straight / 2);
      group.add(c);
    }
  }
  // Poleas
  const pulleyGeo = new THREE.CylinderGeometry(PR, PR, 0.07, 28);
  pulleyGeo.rotateZ(Math.PI / 2);
  const pulleyMat = f.make('chrome');
  const pFront = new THREE.Mesh(pulleyGeo, pulleyMat);
  pFront.position.set(0, yC, zFront);
  const pRear = new THREE.Mesh(pulleyGeo, pulleyMat);
  pRear.position.set(0, yC, zRear);
  group.add(pFront, pRear);
  // Spokes visibles en las poleas
  const spokeGeo = new THREE.BoxGeometry(0.072, PR * 1.7, 0.004);
  const spokeMat = f.make('paintOrange');
  const sF = new THREE.Mesh(spokeGeo, spokeMat);
  const sR = new THREE.Mesh(spokeGeo, spokeMat);
  pFront.add(sF);
  pRear.add(sR);
  // Soporte trasero de la polea
  const bracketMat = f.make('paintNavy');
  for (const x of [-0.042, 0.042]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.06, 0.26), bracketMat);
    br.position.set(x, yC, zRear + 0.12);
    group.add(br);
  }

  // Palas
  const scoopGeo = new THREE.BoxGeometry(0.056, 0.026, 0.004);
  scoopGeo.translate(0, 0.013, 0);
  const scoops = new THREE.InstancedMesh(scoopGeo, f.make('paintOrangeLight'), COUNT);
  scoops.frustumCulled = false;
  group.add(scoops);
  // Material arrastrado (terrones)
  const clodGeo = new THREE.DodecahedronGeometry(0.011, 0);
  const clodMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.95 });
  clodMat.userData.baseOpacity = 1;
  const clods = new THREE.InstancedMesh(clodGeo, clodMat, COUNT);
  clods.frustumCulled = false;
  group.add(clods);

  const d = new THREE.Object3D();
  const place = (s: number) => {
    s = ((s % loop) + loop) % loop;
    const half = Math.PI * PR;
    if (s < straight) {
      // tramo inferior: de adelante hacia atrás (arrastra material)
      d.position.set(0, yC - PR, zFront - s);
      d.rotation.set(Math.PI, 0, 0);
      return 'bottom';
    } else if (s < straight + half) {
      const t = (s - straight) / PR;
      d.position.set(0, yC - Math.cos(t) * PR, zRear - Math.sin(t) * PR);
      d.rotation.set(Math.PI + t, 0, 0);
    } else if (s < 2 * straight + half) {
      const u = s - straight - half;
      d.position.set(0, yC + PR, zRear + u);
      d.rotation.set(0, 0, 0);
    } else {
      const t = (s - 2 * straight - half) / PR;
      d.position.set(0, yC + Math.cos(t) * PR, zFront + Math.sin(t) * PR);
      d.rotation.set(t, 0, 0);
    }
    return 'other';
  };
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const update = (phase: number, loaded: number) => {
    for (let i = 0; i < COUNT; i++) {
      const s = (i / COUNT) * loop + phase;
      const where = place(s);
      d.updateMatrix();
      scoops.setMatrixAt(i, d.matrix);
      if (where === 'bottom' && loaded > 0.05 && ((i * 7) % 10) / 10 < loaded) {
        d.position.y -= 0.012;
        d.position.z -= 0.012;
        d.rotation.set(i, i * 0.7, 0);
        d.scale.setScalar(0.7 + ((i * 13) % 7) / 10);
        d.updateMatrix();
        clods.setMatrixAt(i, d.matrix);
        d.scale.setScalar(1);
      } else {
        clods.setMatrixAt(i, hidden);
      }
    }
    scoops.instanceMatrix.needsUpdate = true;
    clods.instanceMatrix.needsUpdate = true;
    const rot = -phase / PR;
    pFront.rotation.x = rot;
    pRear.rotation.x = rot;
  };
  update(0, 0);
  shadowed(group);
  const a = anchor('muck', 0, yC - 0.02, zRear - 0.02);
  group.add(a);
  return { group, anchor: a, update };
}
