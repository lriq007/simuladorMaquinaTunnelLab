import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LAYOUT, OBLIQUE_JOINT_DEG, type ModuleId } from '../sim/machine';
import type { BichoModel } from './BichoModel';
import type { MatKind } from './materials';

/**
 * Reemplazo por la geometría real del archivo .step (Fusion 360 → STEP → GLB).
 *
 * public/models/bicho-v2.glb          geometría en alta resolución con paleta B.I.C.H.O.
 * public/models/bicho-v2.config.json  transformación y mapeo de componentes → piezas animadas
 */
type Target =
  | 'cabezal'
  | 'cabezal-eje'
  | 'cabezal-interior'
  | 'cabezal-casing'
  | 'direccion-base'
  | 'direccion-base-casing'
  | 'cuna1'
  | 'cuna1-casing'
  | 'cuna2'
  | 'cuna2-casing'
  | 'propulsor'
  | 'propulsor-casing'
  | 'propulsor-trasero'
  | 'propulsor-trasero-tapa'
  | 'propulsor-trasero-casing'
  | 'orugas'
  | 'bolsa'
  | 'casing'
  | 'muck'
  | 'fijo';

interface SwapConfig {
  scale?: number;
  rotationDeg?: [number, number, number];
  offset?: [number, number, number];
  map?: Record<string, Target>;
  keepMaterials?: boolean;
}

const GUESS: [RegExp, Target][] = [
  [/cu[nñ]a.?1|anillo.?1|wedge.?1/i, 'cuna1'],
  [/cu[nñ]a.?2|anillo.?2|wedge.?2/i, 'cuna2'],
  [/direc|moduloDIR/i, 'direccion-base'],
  [/motor.*cabezal|casing.*cabezal|corona/i, 'cabezal-casing'],
  [/cabezal|erosi|cono|embudo|cutter/i, 'cabezal'],
  [/oruga|track|eslab/i, 'orugas'],
  [/bolsa|toro|bag/i, 'bolsa'],
  [/propul/i, 'propulsor'],
  [/pala|polea|muck|tuber/i, 'muck'],
  [/casing|soporte|trasero/i, 'casing'],
];

const MAT_FOR: Record<Target, MatKind> = {
  cabezal: 'blackAnodized',
  'cabezal-eje': 'gunmetal',
  'cabezal-interior': 'aluminum',
  'cabezal-casing': 'paintNavy',
  'direccion-base': 'paintNavy',
  'direccion-base-casing': 'paintNavy',
  cuna1: 'paintOrange',
  'cuna1-casing': 'paintOrange',
  cuna2: 'paintOrangeLight',
  'cuna2-casing': 'paintOrangeLight',
  propulsor: 'steelCan',
  'propulsor-casing': 'steelCan',
  'propulsor-trasero': 'gunmetal',
  'propulsor-trasero-tapa': 'gunmetal',
  'propulsor-trasero-casing': 'gunmetal',
  orugas: 'rubber',
  bolsa: 'bag',
  casing: 'paintNavy',
  muck: 'paintOrangeLight',
  fijo: 'aluminum',
};

const MODULE_OF: Record<Target, ModuleId> = {
  cabezal: 'cabezal',
  'cabezal-eje': 'cabezal',
  'cabezal-interior': 'cabezal',
  'cabezal-casing': 'cabezal',
  'direccion-base': 'direccion',
  'direccion-base-casing': 'direccion',
  cuna1: 'direccion',
  'cuna1-casing': 'direccion',
  cuna2: 'direccion',
  'cuna2-casing': 'direccion',
  propulsor: 'propulsion',
  'propulsor-casing': 'propulsion',
  'propulsor-trasero': 'propulsion',
  'propulsor-trasero-tapa': 'propulsion',
  'propulsor-trasero-casing': 'propulsion',
  orugas: 'propulsion',
  bolsa: 'propulsion',
  casing: 'casing',
  muck: 'muck',
  fijo: 'casing',
};

/** Etiquetas descriptivas mostradas al pasar el cursor sobre cada pieza 3D. */
const PART_LABEL_OF: Record<Target, string> = {
  cabezal: 'Cabezal · Disco Ø500 azul, 12 rastras naranjas, cola de pez y 4 paletas',
  'cabezal-eje': 'Cabezal · Eje 4140 D50 azul y corona Z64 grafito',
  'cabezal-interior': 'Cabezal · 2× Servos SEW naranjos, manifold de agua azul y nodo Arduino + IMU',
  'cabezal-casing': 'Cabezal · Carcasa exterior azul marino lata 0,8 mm y marcas LIFT/FORK',
  'direccion-base': 'Director · Base fija azul marino, servo M1 naranjo, 60 rodillos UHMW y 3× SEW L',
  'direccion-base-casing': 'Director · Carcasa exterior base azul marino y collar delantero azul',
  cuna1: 'Director · Tramo giratorio M1 azul, corona Z76, 66 bolas y servo M2 naranjo',
  'cuna1-casing': 'Director · Carcasa exterior tramo M1 azul y marcas FORK',
  cuna2: 'Director · Brida oblicua delantera M2 naranja (10°) y 66 bolas',
  'cuna2-casing': 'Director · Carcasa exterior tramo M2 naranja y marcas LIFT',
  propulsor: 'Propulsión · Tubo central alu Ø172 gris, rueda Z100 bronce-naranjo y 5 piñones azules Z15',
  'propulsor-casing': 'Propulsión · 5 franjas de carcasa azul marino lata 0,8 mm y tapas grafito',
  'propulsor-trasero': 'Propulsión · Caja trasera gris con 3 motores SEW L naranjos y placa CT1',
  'propulsor-trasero-tapa': 'Propulsión · Placa trasera CT6 azul marino y 4 escuadras CT10 al casing',
  'propulsor-trasero-casing': 'Propulsión · Carcasa exterior azul marino lata 0,8 mm caja trasera de motores',
  orugas: 'Propulsión · Casete de oruga desmontable (banda negra + bastidor azul + detalles naranjos)',
  bolsa: 'Propulsión · Bolsa toroidal de lona PVC azul marino 0,4 mm',
  casing: 'Casing plegable · Módulo desplegable con aros acero gris, lona naranja y pasadores bronce',
  muck: 'Extracción · Tubería de agua Ø25 azul y línea de extracción slurry 2" grafito',
  fijo: 'Estructura fija',
};

/** Ventanas de desvanecimiento rápido y completo [inicio, fin] al expandir la vista explosionada. */
const FADE_SHELL_CFG: Partial<Record<Target, { start: number; end: number; renderOrder: number }>> = {
  bolsa: { start: 0.02, end: 0.22, renderOrder: 6 },
  'cabezal-casing': { start: 0.03, end: 0.28, renderOrder: 4 },
  'direccion-base-casing': { start: 0.03, end: 0.28, renderOrder: 4 },
  'cuna1-casing': { start: 0.03, end: 0.28, renderOrder: 4 },
  'cuna2-casing': { start: 0.03, end: 0.28, renderOrder: 4 },
  'propulsor-trasero-casing': { start: 0.03, end: 0.28, renderOrder: 4 },
  'propulsor-casing': { start: 0.05, end: 0.32, renderOrder: 3 },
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

const MODEL_FILE = 'bicho-v2.glb';
const CONFIG_FILE = 'bicho-v2.config.json';

export async function tryLoadRealGeometry(model: BichoModel): Promise<boolean> {
  const base = `${import.meta.env.BASE_URL}models/`;
  try {
    const head = await fetch(`${base}${MODEL_FILE}`, { method: 'HEAD' });
    const type = head.headers.get('content-type') || '';
    if (!head.ok || type.includes('text/html')) return false;
  } catch {
    return false;
  }
  let cfg: SwapConfig = {};
  try {
    const r = await fetch(`${base}${CONFIG_FILE}`, { cache: 'no-cache' });
    if (r.ok && !(r.headers.get('content-type') || '').includes('text/html')) cfg = await r.json();
  } catch {
    /* configuración por defecto */
  }

  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(`${base}${MODEL_FILE}`).catch((err) => {
    console.error(`[BICHO] Error cargando ${MODEL_FILE}:`, err);
    return null;
  });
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
  model.muck.group.position.set(0, 0, 0);
  model.propulsor.group.position.set(0, 0, LAYOUT.propulsor.z0);
  model.rearMotorsHolder.position.set(0, 0, 0);
  model.rearMotorsCapHolder.position.set(0, 0, 0);
  model.bagHolder.position.set(0, 0, 0);
  model.steering.group.position.set(0, 0, LAYOUT.steeringBase.z0);
  model.cutter.drive.position.set(0, 0, 0);
  model.cutter.driveSpinner.rotation.set(0, 0, 0);
  model.cutter.head.position.set(0, 0, LAYOUT.cutterDriveLength);
  model.cutter.spinner.rotation.set(0, 0, 0);
  st.apply(0, 180, OBLIQUE_JOINT_DEG, 0);
  model.root.add(holder);
  model.root.updateMatrixWorld(true);

  const targets: Record<Target, THREE.Object3D> = {
    cabezal: model.cutter.spinner,
    'cabezal-eje': model.cutter.driveSpinner,
    'cabezal-interior': model.cutter.drive,
    'cabezal-casing': model.cutter.drive,
    'direccion-base': st.group,
    'direccion-base-casing': st.group,
    cuna1: st.wedge1Pivot,
    'cuna1-casing': st.wedge1Pivot,
    cuna2: st.wedge2Pivot,
    'cuna2-casing': st.wedge2Pivot,
    propulsor: model.propulsor.group,
    'propulsor-casing': model.propulsor.group,
    'propulsor-trasero': model.rearMotorsHolder,
    'propulsor-trasero-tapa': model.rearMotorsCapHolder,
    'propulsor-trasero-casing': model.rearMotorsHolder,
    orugas: model.propulsor.group,
    bolsa: model.bagHolder,
    casing: model.rear.group,
    muck: model.muck.group,
    fijo: model.rear.group,
  };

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

  // Ángulos exactos de las 5 estaciones de orugas en Ensamble 2 Copy.step (upright: 90° arriba)
  const STATION_DEG = [90, 162, 234, 306, 18];
  const cutPlanes = model.factory.getCutPlanes();
  const replaced = new Set<Target>();

  for (const [node, t] of assignments) {
    const orugaMatch = t === 'orugas' ? /^Oruga_([FR])([0-4])$/.exec(node.name) : null;
    const casingModMatch = t === 'casing' ? /^Casing_Mod([1-5])$/.exec(node.name) : null;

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
    } else if (casingModMatch) {
      const modHolder = new THREE.Group();
      modHolder.name = `casingMod:${node.name}`;
      modHolder.userData.real = true;
      model.rear.group.add(modHolder);
      modHolder.updateMatrixWorld(true);
      modHolder.attach(node);
      model.rearCasingModules.push({
        node: modHolder,
        index: Number(casingModMatch[1]) - 1,
      });
    } else {
      targets[t].attach(node);
    }

    replaced.add(t);

    const fadeCfg = FADE_SHELL_CFG[t];
    const isCuttableShell =
      Boolean(fadeCfg) || t === 'casing' || t === 'propulsor-trasero' || t === 'propulsor-trasero-tapa';
    const partLabel = PART_LABEL_OF[t];
    const modId = MODULE_OF[t];

    if (cfg.keepMaterials) {
      const clonedBySrc = new Map<THREE.Material, THREE.Material>();
      const cloneMat = (src: THREE.Material): THREE.Material => {
        if (clonedBySrc.has(src)) return clonedBySrc.get(src)!;
        const m = src.clone();
        const std = m as THREE.MeshStandardMaterial;
        if ('envMapIntensity' in std) std.envMapIntensity = 0.98;
        if (isCuttableShell) {
          m.clippingPlanes = cutPlanes;
          m.clipShadows = true;
          m.side = THREE.DoubleSide;
        }
        // Evitar z-fighting entre la lona PVC terracota de espesor cero y los aros galvanizados del casing trasero
        if (t === 'casing' && /Lona PVC/i.test(m.name)) {
          m.polygonOffset = true;
          m.polygonOffsetFactor = 1.5;
          m.polygonOffsetUnits = 1.5;
        }
        const baseTransparent = m.transparent || m.opacity < 0.99;
        if (baseTransparent) {
          m.transparent = true;
          m.depthWrite = false;
        }
        m.userData.baseOpacity = m.opacity;
        m.userData.baseTransparent = baseTransparent;
        m.userData.ghostAmount = 0;
        m.userData.casingAlpha = 1;
        clonedBySrc.set(src, m);
        model.trackOwnedMaterial(m);
        return m;
      };

      node.traverse((c) => {
        c.userData.partLabel = partLabel;
        c.userData.moduleId = modId;
        const mesh = c as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneMat)
          : cloneMat(mesh.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const firstMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (firstMat?.userData.baseTransparent) {
          mesh.castShadow = false;
          mesh.renderOrder = 2;
        }
      });
    } else {
      const mat = model.factory.make(MAT_FOR[t], { shell: isCuttableShell });
      node.traverse((c) => {
        c.userData.partLabel = partLabel;
        c.userData.moduleId = modId;
        const m = c as THREE.Mesh;
        if (m.isMesh) {
          m.material = mat;
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
    }

    if (fadeCfg) {
      model.fadingCasings.push({
        node,
        start: fadeCfg.start,
        end: fadeCfg.end,
        renderOrder: fadeCfg.renderOrder,
      });
    }

    model.groups[modId].push(node);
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
  if (replaced.has('cabezal-interior') || replaced.has('cabezal-casing') || replaced.has('cabezal-eje')) {
    hideIn(model.cutter.drive, [model.cutter.driveSpinner]);
  }
  if (replaced.has('cuna1') || replaced.has('cuna1-casing')) {
    hideIn(st.wedge1Pivot, [st.wedge1FrontMount]);
    hideIn(st.wedge1FrontMount, [st.wedge2Pivot]);
  }
  if (replaced.has('cuna2') || replaced.has('cuna2-casing')) {
    hideIn(st.wedge2Pivot, [st.wedge2FrontMount]);
    hideIn(st.wedge2FrontMount, [st.frontRoll]);
  }
  if (replaced.has('direccion-base') || replaced.has('direccion-base-casing')) hideIn(st.group, [st.wedge1Pivot]);
  if (replaced.has('propulsor') || replaced.has('propulsor-casing') || replaced.has('propulsor-trasero') || replaced.has('propulsor-trasero-tapa')) {
    hideIn(model.propulsor.group, [model.propulsor.bag, model.bagHolder, model.rearMotorsHolder]);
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
