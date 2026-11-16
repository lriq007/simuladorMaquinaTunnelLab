import * as THREE from 'three';
import { MACHINE_LENGTH, nominalRoute, START } from '../sim/physics';
import { BRAND, type TextureSet } from './materials';

/**
 * Entorno de conducción: superficie, sección geológica, túnel excavado (tipo rayos X),
 * casing desplegado, ruta nominal y punto de llegada.
 */
export class DriveWorld {
  group = new THREE.Group();
  private tunnel: THREE.Mesh;
  private tunnelMat: THREE.MeshStandardMaterial;
  private lining: THREE.InstancedMesh;
  private builtVersion = -1;
  private disposables: { dispose(): void }[] = [];
  private readonly MAX_RINGS = 140;

  constructor(tex: TextureSet) {
    this.group.name = 'driveWorld';

    // Superficie (y = 0)
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x24211c,
      roughness: 0.95,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 70), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(-2, 0, 15);
    this.group.add(ground);
    const grid = new THREE.GridHelper(70, 70, 0x5a5e6c, 0x34373f);
    grid.position.set(-2, 0.002, 15);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.5;
    this.group.add(grid);
    this.disposables.push(groundMat, ground.geometry, grid.geometry, grid.material as THREE.Material);

    // Pared de sección geológica (a la izquierda de la ruta)
    const strataMat = new THREE.MeshStandardMaterial({ map: tex.strata, roughness: 1 });
    strataMat.map = tex.strata.clone();
    strataMat.map.repeat.set(4, 1);
    strataMat.map.needsUpdate = true;
    const strata = new THREE.Mesh(new THREE.PlaneGeometry(50, 6), strataMat);
    strata.position.set(2.2, -3, 15);
    strata.rotation.y = -Math.PI / 2;
    this.group.add(strata);
    this.disposables.push(strataMat, strataMat.map, strata.geometry);

    // Pozo de lanzamiento: marco en superficie
    const frameMat = new THREE.MeshStandardMaterial({ color: BRAND.steel, metalness: 0.8, roughness: 0.35 });
    const pit = new THREE.Group();
    const beamGeo = new THREE.BoxGeometry(1.4, 0.05, 0.05);
    for (const z of [-0.9, 0.5]) {
      const b = new THREE.Mesh(beamGeo, frameMat);
      b.position.set(0, 0.03, z);
      pit.add(b);
    }
    const sideGeo = new THREE.BoxGeometry(0.05, 0.05, 1.45);
    for (const x of [-0.7, 0.7]) {
      const b = new THREE.Mesh(sideGeo, frameMat);
      b.position.set(x, 0.03, -0.2);
      pit.add(b);
    }
    this.group.add(pit);
    this.disposables.push(frameMat, beamGeo, sideGeo);

    // Túnel excavado (superficie translúcida tipo rayos X)
    this.tunnelMat = new THREE.MeshStandardMaterial({
      map: tex.soil,
      color: 0xb08a68,
      roughness: 0.9,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.tunnel = new THREE.Mesh(new THREE.BufferGeometry(), this.tunnelMat);
    this.tunnel.renderOrder = 2;
    this.group.add(this.tunnel);
    this.disposables.push(this.tunnelMat);

    // Casing desplegado
    const ringGeo = new THREE.TorusGeometry(0.235, 0.012, 8, 40);
    const ringMat = new THREE.MeshStandardMaterial({ color: BRAND.steel, metalness: 0.9, roughness: 0.3 });
    this.lining = new THREE.InstancedMesh(ringGeo, ringMat, this.MAX_RINGS);
    this.lining.count = 0;
    this.lining.frustumCulled = false;
    this.group.add(this.lining);
    this.disposables.push(ringGeo, ringMat);

    // Ruta nominal (línea discontinua naranja)
    const route = nominalRoute();
    const routeGeo = new THREE.BufferGeometry().setFromPoints(route);
    const routeMat = new THREE.LineDashedMaterial({ color: BRAND.orange, dashSize: 0.25, gapSize: 0.18, transparent: true, opacity: 0.85 });
    const routeLine = new THREE.Line(routeGeo, routeMat);
    routeLine.computeLineDistances();
    this.group.add(routeLine);
    this.disposables.push(routeGeo, routeMat);

    // Marca de 5 m (inicio de la curva obligatoria)
    const gateMat = new THREE.MeshBasicMaterial({ color: BRAND.lightGray, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
    const gate = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.45, 4, 1), gateMat);
    gate.rotation.z = Math.PI / 4;
    gate.position.copy(START.front).add(new THREE.Vector3(0, 0, 5));
    this.group.add(gate);
    this.disposables.push(gateMat, gate.geometry);

    // Llegada: marco cuadrado + poste hasta la superficie
    const tMat = new THREE.MeshBasicMaterial({ color: BRAND.orange, side: THREE.DoubleSide });
    const target = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.56, 4, 1), tMat);
    target.rotation.z = Math.PI / 4;
    target.position.copy(START.target);
    target.lookAt(START.target.clone().add(new THREE.Vector3(-Math.sin(THREE.MathUtils.degToRad(8)), 0, Math.cos(THREE.MathUtils.degToRad(8)))));
    target.rotateZ(Math.PI / 4);
    this.group.add(target);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, -START.target.y, 0.03), tMat);
    post.position.set(START.target.x, START.target.y / 2, START.target.z);
    this.group.add(post);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), tMat);
    flag.position.set(START.target.x, 0.2, START.target.z);
    this.group.add(flag);
    this.disposables.push(tMat, target.geometry, post.geometry, flag.geometry);
  }

  /** Reconstruye túnel y casing cuando la ruta cambia. */
  update(path: THREE.Vector3[], version: number, frontPoint: THREE.Vector3, rearPoint: THREE.Vector3) {
    if (version === this.builtVersion && this.tunnel.geometry.attributes.position) return;
    this.builtVersion = version;

    // Túnel: desde el pozo hasta el frente
    const pts: THREE.Vector3[] = [START.position.clone().add(new THREE.Vector3(0, 0, -0.4))];
    for (const p of path) pts.push(p);
    pts.push(rearPoint.clone());
    pts.push(frontPoint.clone());
    const clean: THREE.Vector3[] = [];
    for (const p of pts) if (!clean.length || clean[clean.length - 1].distanceTo(p) > 0.05) clean.push(p);
    if (clean.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(clean, false, 'centripetal');
    const len = curve.getLength();
    const segs = Math.max(8, Math.min(600, Math.round(len * 8)));
    const geo = new THREE.TubeGeometry(curve, segs, 0.255, 28, false);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len * 0.8);
    this.tunnel.geometry.dispose();
    this.tunnel.geometry = geo;

    // Casing desplegado cada 0,4 m detrás de la máquina
    const d = new THREE.Object3D();
    let n = 0;
    const behind = new THREE.CatmullRomCurve3(
      [START.position.clone().add(new THREE.Vector3(0, 0, -0.4)), ...path, rearPoint.clone()].filter(
        (p, i, arr) => i === 0 || p.distanceTo(arr[i - 1]) > 0.05
      )
    );
    const bl = behind.points.length >= 2 ? behind.getLength() : 0;
    for (let s = 0.2; s < bl - 0.1 && n < this.MAX_RINGS; s += 0.4) {
      const t = s / bl;
      const p = behind.getPointAt(t);
      const tg = behind.getTangentAt(t);
      d.position.copy(p);
      d.lookAt(p.clone().add(tg));
      d.updateMatrix();
      this.lining.setMatrixAt(n++, d.matrix);
    }
    this.lining.count = n;
    this.lining.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.tunnel.geometry.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
