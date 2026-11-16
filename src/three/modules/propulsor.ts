import * as THREE from 'three';
import type { MaterialFactory } from '../materials';
import { LAYOUT } from '../../sim/machine';
import { anchor, cylZ, ringZ, shadowed } from './util';

/**
 * Propulsor: casing Ø350 con compuertas, espina central, 4 mamparos, 10 orugas (5 posiciones
 * angulares × 2 tramos) movidas por 5 motores, todo dentro de la bolsa toroidal.
 */
export interface PropulsorBuild {
  group: THREE.Group;
  bag: THREE.Mesh;
  bagMaterial: THREE.MeshPhysicalMaterial;
  tracks: THREE.InstancedMesh;
  anchor: THREE.Object3D;
  /** fase en metros recorridos por los eslabones; bagPhase en vueltas de la bolsa */
  update(trackPhase: number, bagPhase: number): void;
}

const PITCH = 0.0142;
const LINKS_PER_TRACK = 87;
const SPROCKET_R = 0.02;
const LOOP = PITCH * LINKS_PER_TRACK; // ≈1,235 m
const STRAIGHT = (LOOP - 2 * Math.PI * SPROCKET_R) / 2; // ≈0,555 m

export function buildPropulsor(f: MaterialFactory): PropulsorBuild {
  const { z0, z1 } = LAYOUT.propulsor;
  const len = z1 - z0;
  const rIn = LAYOUT.innerRadius;
  const rOut = LAYOUT.cutRadius;

  const group = new THREE.Group();
  group.name = 'propulsor';
  group.position.z = z0;

  // ---- Casing (lata de acero 0,8 mm con compuertas magnéticas) ----
  const can = new THREE.Mesh(cylZ(rIn - 0.006, rIn - 0.006, len, 96, true), f.make('steelCan', { shell: true }));
  group.add(can);
  // 4 anillos de 20 mm
  const ringMat = f.make('paintNavy');
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(ringZ(rIn - 0.004, rIn - 0.02, 0.02), ringMat);
    r.position.z = 0.02 + (i * (len - 0.06)) / 3;
    group.add(r);
  }
  // Espina central Ø168 y mamparos
  const spine = new THREE.Mesh(cylZ(LAYOUT.spineRadius, LAYOUT.spineRadius, len, 48), f.make('aluminum'));
  group.add(spine);
  const bulkMat = f.make('aluminum');
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(ringZ(rIn - 0.02, LAYOUT.spineRadius, 0.003), bulkMat);
    b.position.z = 0.08 + (i * (len - 0.16)) / 3;
    group.add(b);
  }

  // ---- Orugas ----
  const angles = [0, 1, 2, 3, 4].map((k) => Math.PI / 2 + (k * Math.PI * 2) / 5);
  const segStarts = [0.06, 0.06 + STRAIGHT + 2 * SPROCKET_R + 0.12];
  const rOuterRun = rIn + 0.002; // toca la pared interior de la bolsa
  const rCenter = rOuterRun - SPROCKET_R;

  const linkGeo = new THREE.BoxGeometry(0.032, 0.0045, PITCH * 0.86);
  const linkMat = f.make('rubber');
  const count = angles.length * segStarts.length * LINKS_PER_TRACK;
  const tracks = new THREE.InstancedMesh(linkGeo, linkMat, count);
  tracks.castShadow = true;
  tracks.frustumCulled = false;
  group.add(tracks);

  // Ranuras oscuras en el casing y ruedas dentadas
  const slotMat = f.make('blackAnodized', { shell: true });
  const sprocketMat = f.make('chrome');
  const motorMat = f.make('paintOrange');
  const sprocketGeo = new THREE.CylinderGeometry(SPROCKET_R * 0.9, SPROCKET_R * 0.9, 0.03, 20);
  sprocketGeo.rotateZ(Math.PI / 2);
  for (const a of angles) {
    const holder = new THREE.Group();
    holder.rotation.z = a - Math.PI / 2; // el eje local +Y apunta a la oruga
    group.add(holder);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.004, len - 0.08), slotMat);
    slot.position.set(0, rIn - 0.004, len / 2);
    holder.add(slot);
    for (const s of segStarts) {
      for (const zz of [s + SPROCKET_R, s + SPROCKET_R + STRAIGHT]) {
        const sp = new THREE.Mesh(sprocketGeo, sprocketMat);
        sp.position.set(0, rCenter, zz);
        holder.add(sp);
      }
    }
    // Motor entre los dos tramos (5 motores en total)
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.045, 0.075), motorMat);
    motor.position.set(0, rCenter - 0.03, (segStarts[0] + STRAIGHT + 2 * SPROCKET_R + segStarts[1]) / 2);
    holder.add(motor);
  }

  // ---- Bolsa toroidal (perfil tipo estadio, revolucionado) ----
  const capR = (rOut - rIn) / 2;
  const mid = (rOut + rIn) / 2;
  const pts: THREE.Vector2[] = [];
  const N = 18;
  // Lathe: x = radio, y = eje (luego se gira a +Z). Recorre: interior (atrás→adelante),
  // casquete frontal, exterior (adelante→atrás), casquete trasero.
  const addLine = (r0: number, y0: number, r1: number, y1: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const t = i / n;
      pts.push(new THREE.Vector2(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t));
    }
  };
  const addArc = (cy: number, a0: number, a1: number) => {
    for (let i = 0; i < N; i++) {
      const a = a0 + ((a1 - a0) * i) / N;
      pts.push(new THREE.Vector2(mid + Math.cos(a) * capR, cy + Math.sin(a) * capR));
    }
  };
  const yA = capR;
  const yB = len - capR;
  addLine(rIn, yA, rIn, yB, 24);
  addArc(yB, Math.PI, 0); // frente: de interior a exterior pasando por adelante
  addLine(rOut, yB, rOut, yA, 24);
  addArc(yA, 0, -Math.PI); // atrás: de exterior a interior
  pts.push(pts[0].clone());
  const bagGeo = new THREE.LatheGeometry(pts, 128);
  bagGeo.rotateX(Math.PI / 2);
  bagGeo.computeVertexNormals();
  const bagMaterial = f.make('bag', { shell: true }) as THREE.MeshPhysicalMaterial;
  bagMaterial.map = bagMaterial.map!.clone();
  bagMaterial.map.repeat.set(10, 4);
  bagMaterial.map.needsUpdate = true;
  const bag = new THREE.Mesh(bagGeo, bagMaterial);
  bag.renderOrder = 5;
  group.add(bag);

  shadowed(group);
  bag.castShadow = false;

  const a = anchor('propulsion', 0, rOut + 0.05, len * 0.55);
  group.add(a);

  // ---- Animación de eslabones ----
  const d = new THREE.Object3D();
  const placeLink = (s: number, out: THREE.Object3D) => {
    // s en [0, LOOP): recorrido exterior (adelante), rueda delantera, interior (atrás), rueda trasera
    s = ((s % LOOP) + LOOP) % LOOP;
    const half = Math.PI * SPROCKET_R;
    if (s < STRAIGHT) {
      out.position.set(0, rCenter + SPROCKET_R, SPROCKET_R + s);
      out.rotation.set(0, 0, 0);
    } else if (s < STRAIGHT + half) {
      const t = (s - STRAIGHT) / SPROCKET_R; // ángulo
      out.position.set(0, rCenter + Math.cos(t) * SPROCKET_R, SPROCKET_R + STRAIGHT + Math.sin(t) * SPROCKET_R);
      out.rotation.set(t, 0, 0);
    } else if (s < 2 * STRAIGHT + half) {
      const u = s - STRAIGHT - half;
      out.position.set(0, rCenter - SPROCKET_R, SPROCKET_R + STRAIGHT - u);
      out.rotation.set(Math.PI, 0, 0);
    } else {
      const t = (s - 2 * STRAIGHT - half) / SPROCKET_R;
      out.position.set(0, rCenter - Math.cos(t) * SPROCKET_R, SPROCKET_R - Math.sin(t) * SPROCKET_R);
      out.rotation.set(Math.PI + t, 0, 0);
    }
  };
  const holderMat = new THREE.Matrix4();
  const linkMat4 = new THREE.Matrix4();
  const update = (trackPhase: number, bagPhase: number) => {
    let i = 0;
    for (const ang of angles) {
      holderMat.makeRotationZ(ang - Math.PI / 2);
      for (const s0 of segStarts) {
        for (let k = 0; k < LINKS_PER_TRACK; k++) {
          // El tramo exterior arrastra la pared interior de la bolsa hacia adelante;
          // la pared exterior queda quieta respecto del suelo y la máquina avanza.
          placeLink(k * PITCH + trackPhase, d);
          d.position.z += s0;
          d.updateMatrix();
          linkMat4.multiplyMatrices(holderMat, d.matrix);
          tracks.setMatrixAt(i++, linkMat4);
        }
      }
    }
    tracks.instanceMatrix.needsUpdate = true;
    bagMaterial.map!.offset.y = -bagPhase;
  };
  update(0, 0);

  return { group, bag, bagMaterial, tracks, anchor: a, update };
}
