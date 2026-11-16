import * as THREE from 'three';

/** Cilindro a lo largo de +Z, que empieza en z = 0 y termina en z = len. */
export function cylZ(
  rFront: number,
  rRear: number,
  len: number,
  seg = 64,
  open = false
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rFront, rRear, len, seg, 1, open);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, len / 2);
  return g;
}

/** Anillo (tubo de pared gruesa) a lo largo de +Z, desde z = 0. */
export function ringZ(rOut: number, rIn: number, len: number, seg = 96): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: len,
    curveSegments: seg,
    bevelEnabled: true,
    bevelThickness: Math.min(0.003, len * 0.2),
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  return g;
}

/** Corona de dientes como InstancedMesh, en el plano XY a la altura z. */
export function gearTeeth(
  radius: number,
  count: number,
  toothSize: [number, number, number],
  material: THREE.Material,
  z = 0,
  outward = true
): THREE.InstancedMesh {
  const geo = new THREE.BoxGeometry(toothSize[0], toothSize[1], toothSize[2]);
  const inst = new THREE.InstancedMesh(geo, material, count);
  const d = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = radius + (outward ? toothSize[1] / 2 : -toothSize[1] / 2);
    d.position.set(Math.cos(a) * r, Math.sin(a) * r, z);
    d.rotation.set(0, 0, a - Math.PI / 2);
    d.updateMatrix();
    inst.setMatrixAt(i, d.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = true;
  return inst;
}

export function shadowed<T extends THREE.Object3D>(o: T, cast = true, receive = true): T {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
  return o;
}

/** Punto de anclaje para hotspots. */
export function anchor(name: string, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `anchor:${name}`;
  o.position.set(x, y, z);
  return o;
}
