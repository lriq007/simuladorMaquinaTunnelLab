import * as THREE from 'three';
import type { ModuleId } from '../sim/machine';
import { LAYOUT } from '../sim/machine';
import type { Simulation } from '../sim/physics';
import { MaterialFactory, setGhost, type TextureSet } from './materials';
import { buildCutter, type CutterBuild } from './modules/cutterhead';
import { buildPropulsor, type PropulsorBuild } from './modules/propulsor';
import { buildMuck, buildReductor, buildRear, type MuckBuild, type ReductorBuild } from './modules/rear';
import { buildSteering, type SteeringBuild } from './modules/steering';
import { markProcedural } from './assetSwap';

export interface ModelFrame {
  explode: number; // 0..1
  cutaway: number; // 0..1 (animado)
  ghost: Partial<Record<ModuleId, number>>;
  jetsOn: boolean;
  jetIntensity: number;
  muckLoad: number;
  dt: number;
}

/**
 * Modelo procedural completo de B.I.C.H.O. Todo cuelga de `root`, cuyo frame local es el de
 * la máquina (+Z adelante). `assetSwap` puede reemplazar los grupos visuales por geometría real.
 */
export class BichoModel {
  root = new THREE.Group();
  /** Plano de corte (en mundo) que usan los materiales "shell". */
  cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
  private localCut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  factory: MaterialFactory;

  cutter: CutterBuild;
  steering: SteeringBuild;
  reductor: ReductorBuild;
  reductorTrasero: ReductorBuild;
  propulsor: PropulsorBuild;
  /** Contenedor de la bolsa real (se eleva en vista explosionada). */
  bagHolder = new THREE.Group();
  /** Casetes de las 10 orugas reales (expanden radialmente según patrón de 5 en vista explosionada). */
  trackCassettes: { node: THREE.Group; angleRad: number; axialSign: number }[] = [];
  rear: ReturnType<typeof buildRear>;
  muck: MuckBuild;

  groups: Record<ModuleId, THREE.Object3D[]>;
  anchors: Record<ModuleId, THREE.Object3D>;
  private ghostState: Record<ModuleId, number> = {
    cabezal: 0,
    direccion: 0,
    reductor: 0,
    propulsion: 0,
    casing: 0,
    muck: 0,
  };

  constructor(tex: TextureSet) {
    this.root.name = 'BICHO';
    this.factory = new MaterialFactory(tex, [this.cutPlane]);
    const f = this.factory;

    this.rear = buildRear(f);
    this.muck = buildMuck(f);
    this.reductorTrasero = buildReductor(f);
    this.reductorTrasero.group.name = 'reductorTrasero';
    this.reductorTrasero.group.position.z = LAYOUT.reductorTrasero.z0;
    this.propulsor = buildPropulsor(f);
    this.bagHolder.name = 'bagHolder';
    this.propulsor.group.add(this.bagHolder);
    this.reductor = buildReductor(f);
    this.steering = buildSteering(f);
    this.cutter = buildCutter(f);

    this.root.add(
      this.rear.group,
      this.muck.group,
      this.reductorTrasero.group,
      this.propulsor.group,
      this.reductor.group,
      this.steering.group
    );
    this.steering.frontRoll.add(this.cutter.drive, this.cutter.head);

    // Grupos por módulo (para atenuar). El casing del cabezal pertenece al módulo cabezal.
    const steeringParts = [
      this.steering.group.children.filter((c) => c !== this.steering.wedge1Pivot),
      this.steering.wedge1Pivot.children.filter((c) => c !== this.steering.wedge1FrontMount),
      this.steering.wedge1FrontMount.children.filter((c) => c !== this.steering.wedge2Pivot),
      this.steering.wedge2Pivot.children.filter((c) => c !== this.steering.wedge2FrontMount),
      this.steering.wedge2FrontMount.children.filter((c) => c !== this.steering.frontRoll),
    ].flat();
    this.groups = {
      cabezal: [this.cutter.drive, this.cutter.head],
      direccion: steeringParts,
      reductor: [this.reductor.group, this.reductorTrasero.group],
      propulsion: [this.propulsor.group],
      casing: [this.rear.group],
      muck: [this.muck.group],
    };
    this.anchors = {
      cabezal: this.cutter.anchor,
      direccion: this.steering.anchor,
      reductor: this.reductor.anchor,
      propulsion: this.propulsor.anchor,
      casing: this.rear.anchor,
      muck: this.muck.anchor,
    };
    markProcedural(this.root);
  }

  /** Longitud total aproximada (Ensamble 2.step: 3,54 m). */
  static readonly LENGTH = 3.56;
  static readonly CENTER_Z = 1.77;

  update(sim: Simulation, fr: ModelFrame) {
    const e = fr.explode;
    // Separación axial limpia a lo largo de la espina central (+Z)
    this.rear.group.position.z = LAYOUT.rear.z0 - 0.65 * e;
    this.reductorTrasero.group.position.z = LAYOUT.reductorTrasero.z0 - 0.35 * e;
    this.propulsor.group.position.z = LAYOUT.propulsor.z0;
    this.reductor.group.position.z = LAYOUT.reductor.z0 + 0.35 * e;
    this.steering.group.position.z = LAYOUT.steeringBase.z0 + 0.62 * e;
    this.cutter.drive.position.z = 0.2 * e;
    this.cutter.head.position.z = LAYOUT.cutterDriveLength + 0.38 * e;

    // Expansión radial (patrón de 5 estaciones) + axial (2×5) de las 10 orugas reales
    for (const tc of this.trackCassettes) {
      const r = 0.16 * e;
      tc.node.position.set(Math.cos(tc.angleRad) * r, Math.sin(tc.angleRad) * r, tc.axialSign * 0.08 * e);
    }
    // Tuberías centrales (slurry 2" + agua Ø25) suben limpias sobre el esqueleto y orugas
    this.muck.group.position.set(0, 0.49 * e, 0);
    // Bolsa toroidal sube por encima de las tuberías dejando ver el propulsor y orugas
    this.bagHolder.position.set(0, 0.88 * e, 0);

    this.steering.apply(sim.theta1, sim.phi, sim.alphaDeg, 0.18 * e);

    // Animaciones
    this.cutter.spinner.rotation.z = sim.cutterAngle;
    this.cutter.updateJets(fr.jetsOn, fr.jetIntensity, fr.dt);
    this.propulsor.update(sim.trackPhase, sim.bagPhase);
    this.reductor.update(sim.bagPhase);
    this.reductorTrasero.update(sim.bagPhase);
    this.muck.update(sim.conveyorPhase, fr.muckLoad);

    // Plano de corte en coordenadas de mundo
    this.root.updateMatrixWorld(true);
    this.localCut.constant = THREE.MathUtils.lerp(0.6, -0.02, fr.cutaway);
    this.cutPlane.copy(this.localCut).applyMatrix4(this.root.matrixWorld);
    if (fr.cutaway < 0.001) this.cutPlane.constant = 1000;

    // Fantasmas
    for (const id of Object.keys(this.ghostState) as ModuleId[]) {
      const target = fr.ghost[id] ?? 0;
      const cur = this.ghostState[id];
      const next = THREE.MathUtils.damp(cur, target, 8, fr.dt);
      if (Math.abs(next - cur) > 0.0005 || (target === 0 && cur !== 0)) {
        const v = Math.abs(next - target) < 0.002 ? target : next;
        this.ghostState[id] = v;
        for (const g of this.groups[id]) setGhost(g, v);
      }
    }
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh || (o as THREE.Points).isPoints) m.geometry?.dispose();
    });
    this.factory.dispose();
    this.steering.dispose();
  }
}
