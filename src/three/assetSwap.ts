import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LAYOUT, OBLIQUE_JOINT_DEG, type ModuleId } from '../sim/machine';
import type { BichoModel } from './BichoModel';
import type { MatKind } from './materials';

/**
 * Reemplazo opcional por la geometría real (Fusion → STEP → GLB con scripts/step-to-glb.mjs).
 *
 * public/models/bicho.glb          geometría (nombres de componentes conservados)
 * public/models/bicho.config.json  transformación y mapeo de componentes → piezas animadas
 *
 * Destinos posibles en "map":
 *   cabezal | cabezal-casing | direccion-base | cuna1 | cuna2 | reductor | propulsor |
 *   orugas | bolsa | casing | muck | fijo
 */
type Target =
  | 'cabezal'
  | 'cabezal-casing'
  | 'direccion-base'
  | 'cuna1'
  | 'cuna2'
  | 'reductor'
  | 'reductor-trasero'
  | 'propulsor'
  | 'orugas'
  | 'bolsa'
  | 'casing'
  | 'muck'
  | 'fijo';

interface SwapConfig {
  /** Escala de unidades (mm → m = 0.001). */
  scale?: number;
  /** Rotación en grados (XYZ) para que el eje de la máquina quede en +Z y el cabezal adelante. */
  rotationDeg?: [number, number, number];
  /** Traslación en metros tras escalar/rotar, para que la cara trasera quede en z = 0. */
  offset?: [number, number, number];
  /** Nombre de nodo (o expresión regular entre /…/) → destino. */
  map?: Record<string, Target>;
  /** Conservar materiales del archivo en vez de los de marca. */
  keepMaterials?: boolean;
}

const GUESS: [RegExp, Target][] = [
  [/cu[nñ]a.?1|anillo.?1|wedge.?1/i, 'cuna1'],
  [/cu[nñ]a.?2|anillo.?2|wedge.?2/i, 'cuna2'],
  [/direc|moduloDIR/i, 'direccion-base'],
  [/motor.*cabezal|casing.*cabezal|corona/i, 'cabezal-casing'],
  [/cabezal|erosi|cono|embudo|cutter/i, 'cabezal'],
  [/reductor|rodillo/i, 'reductor'],
  [/oruga|track|eslab/i, 'orugas'],
  [/bolsa|toro|bag/i, 'bolsa'],
  [/propul/i, 'propulsor'],
  [/pala|polea|muck/i, 'muck'],
  [/casing|soporte|trasero/i, 'casing'],
];

const MAT_FOR: Record<Target, MatKind> = {
  cabezal: 'blackAnodized',
  'cabezal-casing': 'paintNavy',
  'direccion-base': 'paintNavy',
  cuna1: 'paintOrange',
  cuna2: 'paintOrangeLight',
  reductor: 'gunmetal',
  'reductor-trasero': 'gunmetal',
  propulsor: 'steelCan',
  orugas: 'rubber',
  bolsa: 'bag',
  casing: 'paintNavy',
  muck: 'paintOrangeLight',
  fijo: 'aluminum',
};

const MODULE_OF: Record<Target, ModuleId> = {
  cabezal: 'cabezal',
  'cabezal-casing': 'cabezal',
  'direccion-base': 'direccion',
  cuna1: 'direccion',
  cuna2: 'direccion',
  reductor: 'reductor',
  'reductor-trasero': 'reductor',
  propulsor: 'propulsion',
  orugas: 'propulsion',
  bolsa: 'propulsion',
  casing: 'casing',
  muck: 'muck',
  fijo: 'casing',
};

function matchTarget(name: string, map: Record<string, Target> | undefined): Target | null {
  if (map) {
    for (const [k, v] of Object.entries(map)) {
      if (k.startsWith('/') && k.endsWith('/')) {
        if (new RegExp(k.slice(1, -1), 'i').test(name)) return v;
      } else if (k === name) return v;
    }
  }
  for (const [re, t] of GUESS) if (re.test(name)) return t;
  return null;
}

export async function tryLoadRealGeometry(model: BichoModel): Promise<boolean> {
  const base = `${import.meta.env.BASE_URL}models/`;
  try {
    const head = await fetch(`${base}bicho.glb`, { method: 'HEAD' });
    const type = head.headers.get('content-type') || '';
    if (!head.ok || type.includes('text/html')) return false;
  } catch {
    return false;
  }
  let cfg: SwapConfig = {};
  try {
    const r = await fetch(`${base}bicho.config.json`);
    if (r.ok && !(r.headers.get('content-type') || '').includes('text/html')) cfg = await r.json();
  } catch {
    /* configuración por defecto */
  }

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(`${base}bicho.glb`).catch(() => null);
  if (!gltf) return false;

  const holder = new THREE.Group();
  const s = cfg.scale ?? 1;
  holder.scale.setScalar(s);
  const r = cfg.rotationDeg ?? [0, 0, 0];
  holder.rotation.set(...(r.map((d) => THREE.MathUtils.degToRad(d)) as [number, number, number]));
  holder.position.set(...(cfg.offset ?? [0, 0, 0]));
  holder.add(gltf.scene);

  // Pose neutra completa para adjuntar sin saltos aunque bicho.glb tarde en cargar en red
  const st = model.steering;
  model.rear.group.position.set(0, 0, LAYOUT.rear.z0);
  model.reductorTrasero.group.position.set(0, 0, LAYOUT.reductorTrasero.z0);
  model.muck.group.position.set(0, 0, 0);
  model.propulsor.group.position.set(0, 0, LAYOUT.propulsor.z0);
  model.bagHolder.position.set(0, 0, 0);
  model.reductor.group.position.set(0, 0, LAYOUT.reductor.z0);
  model.steering.group.position.set(0, 0, LAYOUT.steeringBase.z0);
  model.cutter.drive.position.set(0, 0, 0);
  model.cutter.head.position.set(0, 0, LAYOUT.cutterDriveLength);
  model.cutter.spinner.rotation.set(0, 0, 0);
  st.apply(0, 180, OBLIQUE_JOINT_DEG, 0);
  model.root.add(holder);
  model.root.updateMatrixWorld(true);

  const targets: Record<Target, THREE.Object3D> = {
    cabezal: model.cutter.spinner,
    'cabezal-casing': model.cutter.drive,
    'direccion-base': st.group,
    cuna1: st.wedge1Pivot,
    cuna2: st.wedge2Pivot,
    reductor: model.reductor.group,
    'reductor-trasero': model.reductorTrasero.group,
    propulsor: model.propulsor.group,
    orugas: model.propulsor.group,
    bolsa: model.bagHolder,
    casing: model.rear.group,
    muck: model.muck.group,
    fijo: model.rear.group,
  };

  // Elegir los nodos de más alto nivel que tengan destino
  const assignments: [THREE.Object3D, Target][] = [];
  const visit = (o: THREE.Object3D) => {
    const t = o === gltf.scene ? null : matchTarget(o.name, cfg.map);
    if (t) {
      assignments.push([o, t]);
      return;
    }
    for (const c of [...o.children]) visit(c);
  };
  visit(gltf.scene);
  if (!assignments.length) {
    holder.removeFromParent();
    return false;
  }

  // Ángulos exactos de las 5 estaciones de orugas en Ensamble 2.step (patrón de 5)
  const STATION_DEG = [356, 68, 140, 212, 283];
  const replaced = new Set<Target>();
  for (const [node, t] of assignments) {
    const orugaMatch = t === 'orugas' ? /^Oruga_([FR])([0-4])$/.exec(node.name) : null;
    if (orugaMatch) {
      const cassette = new THREE.Group();
      cassette.name = `cassette:${node.name}`;
      cassette.userData.real = true;
      model.propulsor.group.add(cassette);
      cassette.updateMatrixWorld(true);
      cassette.attach(node);
      const axialSign = orugaMatch[1] === 'F' ? 1 : -1;
      const stationIdx = Number(orugaMatch[2]);
      model.trackCassettes.push({
        node: cassette,
        angleRad: THREE.MathUtils.degToRad(STATION_DEG[stationIdx]),
        axialSign,
      });
    } else {
      targets[t].attach(node);
    }
    replaced.add(t);
    if (!cfg.keepMaterials) {
      const mat = model.factory.make(MAT_FOR[t], { shell: t === 'bolsa' || t === 'casing' });
      node.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) {
          m.material = mat;
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
    }
    model.groups[MODULE_OF[t]].push(node);
  }
  holder.removeFromParent();

  // Ocultar las piezas procedurales equivalentes
  const hideIn = (obj: THREE.Object3D, keep: THREE.Object3D[] = []) => {
    for (const c of obj.children) {
      if (keep.includes(c) || c.name.startsWith('anchor:') || c.userData.real) continue;
      if ((c as THREE.Mesh).isMesh || (c as THREE.Points).isPoints || c.type === 'Group') {
        if (c.userData.procedural) c.visible = false;
      }
    }
  };
  for (const [node] of assignments) node.traverse((c) => (c.userData.real = true));
  if (replaced.has('cabezal')) hideIn(model.cutter.spinner);
  if (replaced.has('cabezal-casing')) hideIn(model.cutter.drive);
  if (replaced.has('cuna1')) hideIn(st.wedge1Pivot, [st.wedge1FrontMount]);
  if (replaced.has('cuna2')) hideIn(st.wedge2Pivot, [st.wedge2FrontMount]);
  if (replaced.has('direccion-base')) hideIn(st.group, [st.wedge1Pivot]);
  if (replaced.has('reductor')) hideIn(model.reductor.group);
  if (replaced.has('reductor-trasero')) hideIn(model.reductorTrasero.group);
  if (replaced.has('propulsor')) {
    hideIn(model.propulsor.group, [model.propulsor.bag, model.bagHolder]);
    model.propulsor.tracks.visible = false;
  }
  if (replaced.has('orugas')) model.propulsor.tracks.visible = false;
  if (replaced.has('bolsa')) model.propulsor.bag.visible = false;
  if (replaced.has('casing')) hideIn(model.rear.group);
  if (replaced.has('muck')) hideIn(model.muck.group);
  return true;
}

/** Marca como procedurales todos los objetos actuales del modelo (llamar tras construirlo). */
export function markProcedural(root: THREE.Object3D) {
  root.traverse((o) => (o.userData.procedural = true));
}
