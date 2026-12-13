import * as THREE from 'three';
import type { CalloutSpec, ModuleId } from '../sim/machine';
import { LAYOUT } from '../sim/machine';
import type { Simulation } from '../sim/physics';
import { MaterialFactory, setCasingFade, setGhost, type TextureSet } from './materials';
import { buildCutter, type CutterBuild } from './modules/cutterhead';
import { buildPropulsor, type PropulsorBuild } from './modules/propulsor';
import { buildMuck, buildRear, type MuckBuild } from './modules/rear';
import { buildSteering, type SteeringBuild } from './modules/steering';
import { markProcedural } from './assetSwap';
import { anchor } from './modules/util';

export interface ModelFrame {
  explode: number; // 0..1
  cutaway: number; // 0..1 (animado)
  ghost: Partial<Record<ModuleId, number>>;
  jetsOn: boolean;
  jetIntensity: number;
  muckLoad: number;
  dt: number;
}

export interface FadingCasing {
  node: THREE.Object3D;
  /** Rango [start, end] dentro de explode (0..1) donde la carcasa desaparece progresivamente. */
  start: number;
  end: number;
  renderOrder: number;
}

/**
 * Modelo completo de B.I.C.H.O. Todo cuelga de `root`, cuyo frame local es el de
 * la máquina (+Z adelante, +Y arriba). `assetSwap` carga la geometría fiel desde `bicho.glb`.
 */
export class BichoModel {
  root = new THREE.Group();
  /** Plano de corte (en mundo) que usan las carcasas exteriores y la bolsa. */
  cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
  private localCut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  factory: MaterialFactory;

  cutter: CutterBuild;
  steering: SteeringBuild;
  propulsor: PropulsorBuild;
  /** Contenedor de la caja trasera de 3 motores SEW (parte del módulo Propulsión). */
  rearMotorsHolder = new THREE.Group();
  /** Tapa trasera CT6 + escuadras CT10 de la caja de motores (se abre hacia atrás al explosionar). */
  rearMotorsCapHolder = new THREE.Group();
  /** Contenedor de la bolsa toroidal real (se desvanece primero al explosionar). */
  bagHolder = new THREE.Group();
  /** Casetes de las 10 orugas reales (expanden radialmente en el patrón exacto de 5). */
  trackCassettes: { node: THREE.Group; angleRad: number; axialSign: number }[] = [];
  /** 5 módulos apilables del casing trasero (se despliegan en abanico axial al explosionar). */
  rearCasingModules: { node: THREE.Group; index: number }[] = [];
  /** Carcasas exteriores (latas 0,8 mm + bolsa) que desaparecen gradualmente al expandir. */
  fadingCasings: FadingCasing[] = [];
  private ownedMaterials: THREE.Material[] = [];

  rear: ReturnType<typeof buildRear>;
  muck: MuckBuild;

  groups: Record<ModuleId, THREE.Object3D[]>;
  anchors: Record<ModuleId, THREE.Object3D>;
  calloutAnchors: Record<CalloutSpec['id'], THREE.Object3D>;

  private ghostState: Record<ModuleId, number> = {
    cabezal: 0,
    direccion: 0,
    propulsion: 0,
    casing: 0,
    muck: 0,
  };
  private lastExplodeFade = -1;

  constructor(tex: TextureSet) {
    this.root.name = 'BICHO';
    this.factory = new MaterialFactory(tex, [this.cutPlane]);
    const f = this.factory;

    this.rear = buildRear(f);
    this.muck = buildMuck(f);
    this.propulsor = buildPropulsor(f);
    this.rearMotorsHolder.name = 'rearMotorsHolder';
    this.rearMotorsCapHolder.name = 'rearMotorsCapHolder';
    this.rearMotorsHolder.add(this.rearMotorsCapHolder);
    this.bagHolder.name = 'bagHolder';
    this.propulsor.group.add(this.rearMotorsHolder, this.bagHolder);
    this.steering = buildSteering(f);
    this.cutter = buildCutter(f);

    this.root.add(
      this.rear.group,
      this.muck.group,
      this.propulsor.group,
      this.steering.group
    );
    this.steering.frontRoll.add(this.cutter.drive, this.cutter.head);

    // Grupos por módulo (5 módulos: el tramo delantero de rodadura es parte integrada de Director).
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
      propulsion: [this.propulsor.group],
      casing: [this.rear.group],
      muck: [this.muck.group],
    };
    this.anchors = {
      cabezal: this.cutter.anchor,
      direccion: this.steering.anchor,
      propulsion: this.propulsor.anchor,
      casing: this.rear.anchor,
      muck: this.muck.anchor,
    };

    // Anclas 3D para etiquetas descriptivas de la vista explosionada (siguen a cada pieza real)
    const aRotor = anchor('co:rotor', 0, -0.25, 0.08);
    this.cutter.head.add(aRotor);
    const aCabDrive = anchor('co:cabezal-drive', 0, 0.28, 0.28);
    this.cutter.drive.add(aCabDrive);
    const aDirJoint = anchor('co:director-joint', 0, 0.28, 0.22);
    this.steering.wedge1Pivot.add(aDirJoint);
    const aDirBase = anchor('co:director-base', 0, -0.26, 0.06);
    this.steering.group.add(aDirBase);
    const aOrugas = anchor('co:orugas', 0, -0.34, 0.72);
    this.propulsor.group.add(aOrugas);
    const aSpine = anchor('co:propulsor-spine', 0, -0.18, 1.05);
    this.propulsor.group.add(aSpine);
    const aRearMotors = anchor('co:propulsor-rear', 0, -0.26, -0.06);
    this.rearMotorsHolder.add(aRearMotors);
    const aCasingMods = anchor('co:casing-mods', 0, 0.27, 0.08);
    this.rear.group.add(aCasingMods);
    const aPipes = anchor('co:pipes', 0, 0.055, 1.45);
    this.muck.group.add(aPipes);

    this.calloutAnchors = {
      rotor: aRotor,
      'cabezal-drive': aCabDrive,
      'director-joint': aDirJoint,
      'director-base': aDirBase,
      orugas: aOrugas,
      'propulsor-spine': aSpine,
      'propulsor-rear': aRearMotors,
      'casing-mods': aCasingMods,
      pipes: aPipes,
    };

    markProcedural(this.root);
  }

  /** Registra un material clonado de GLB para liberarlo al destruir la escena. */
  trackOwnedMaterial(m: THREE.Material) {
    this.ownedMaterials.push(m);
  }

  /** Longitud total real según Ensamble 2 Copy.step (3,536 m). */
  static readonly LENGTH = 3.536;
  static readonly CENTER_Z = 1.768;

  update(sim: Simulation, fr: ModelFrame) {
    const e = fr.explode;

    // Separación axial compacta y equilibrada de los 5 módulos (el apoyo de rodillos va unido al Director)
    this.rear.group.position.z = LAYOUT.rear.z0 - 0.38 * e;
    this.propulsor.group.position.z = LAYOUT.propulsor.z0;
    this.rearMotorsHolder.position.set(0, 0, -0.15 * e);
    this.rearMotorsCapHolder.position.set(0, 0, -0.1 * e);
    this.steering.group.position.z = LAYOUT.steeringBase.z0 + 0.32 * e;
    this.cutter.drive.position.z = 0.12 * e;
    this.cutter.head.position.z = LAYOUT.cutterDriveLength + 0.24 * e;

    // Despliegue axial limpio de los 5 módulos del casing plegable trasero (con pasadores visibles)
    for (const cm of this.rearCasingModules) {
      cm.node.position.set(0, 0, -0.036 * cm.index * e);
    }

    // Expansión radial (patrón exacto de 5 estaciones) + axial (2×5) de las 10 orugas reales
    for (const tc of this.trackCassettes) {
      const r = 0.15 * e;
      tc.node.position.set(Math.cos(tc.angleRad) * r, Math.sin(tc.angleRad) * r, tc.axialSign * 0.05 * e);
    }

    // Tuberías centrales (agua Ø25 + slurry 2"): suben limpiamente tras desvanecerse el casing
    const pipeT = THREE.MathUtils.clamp((e - 0.22) / 0.65, 0, 1);
    const pipeLift = pipeT * pipeT * (3 - 2 * pipeT);
    this.muck.group.position.set(0, 0.48 * pipeLift, 0);

    // La bolsa toroidal se disuelve suavemente en su lugar
    this.bagHolder.position.set(0, 0.02 * e, 0);

    // Desvanecimiento rápido y completo de todas las carcasas exteriores (latas 0,8 mm + bolsa) al expandir
    if (this.fadingCasings.length && (Math.abs(e - this.lastExplodeFade) > 0.0004 || this.lastExplodeFade < 0)) {
      this.lastExplodeFade = e;
      for (const fc of this.fadingCasings) {
        const t = THREE.MathUtils.clamp((e - fc.start) / (fc.end - fc.start), 0, 1);
        const smooth = t * t * (3 - 2 * t);
        setCasingFade(fc.node, 1 - smooth, fc.renderOrder);
      }
    }

    this.steering.apply(sim.theta1, sim.phi, sim.alphaDeg, 0.14 * e);

    // Animaciones (disco frontal y eje + corona Z64 giran sincronizados)
    this.cutter.spinner.rotation.z = sim.cutterAngle;
    this.cutter.driveSpinner.rotation.z = sim.cutterAngle;
    this.cutter.updateJets(fr.jetsOn, fr.jetIntensity, fr.dt);
    this.propulsor.update(sim.trackPhase, sim.bagPhase);
    this.muck.update(sim.conveyorPhase, fr.muckLoad);

    // Plano de corte en coordenadas de mundo (modo Corte)
    this.root.updateMatrixWorld(true);
    this.localCut.constant = THREE.MathUtils.lerp(0.6, -0.02, fr.cutaway);
    this.cutPlane.copy(this.localCut).applyMatrix4(this.root.matrixWorld);
    if (fr.cutaway < 0.001) this.cutPlane.constant = 1000;

    // Fantasmas por selección de módulo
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
    this.ownedMaterials.forEach((m) => m.dispose());
    this.ownedMaterials.length = 0;
    this.factory.dispose();
    this.steering.dispose();
  }
}
