import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LAYOUT, OBLIQUE_JOINT_DEG, type ModuleId } from '../sim/machine';
import type { BichoModel } from './BichoModel';
import { BRAND, type MatKind } from './materials';

/**
 * Reemplazo por la geometría real del archivo .step (Fusion 360 → STEP → GLB).
 *
 * public/models/bicho-v4.glb          geometría en alta resolución (2.207 cuerpos STEP)
 * public/models/bicho-v4.config.json  transformación y mapeo de componentes → piezas animadas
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
  cabezal: 'Cabezal · Disco Ø500 negro anodizado, 12 rastras naranjas y cola de pez',
  'cabezal-eje': 'Cabezal · Eje central cromado y corona m4 Z64 de bronce',
  'cabezal-interior': 'Cabezal · 2× Motores SEW naranjos, ducha de agua (6 inyectores), triturador y nodo IMU',
  'cabezal-casing': 'Cabezal · Carcasa azul marino metalizada, cápsula de barro y aro labio cromado',
  'direccion-base': 'Director · Base fija azul marino, servo M1, reductor de fricción (60 rodillos UHMW) y 3× SEW L',
  'direccion-base-casing': 'Director · Carcasa base azul marino y collar gunmetal',
  cuna1: 'Director · Cuña 1 naranjo metálico (M1), corona Z76 cobre, 66 bolas y servo M2',
  'cuna1-casing': 'Director · Carcasa exterior Cuña 1 naranjo metálico',
  cuna2: 'Director · Cuña 2 aluminio cepillado (M2, brida oblicua 10°), corona Z76 y 66 bolas',
  'cuna2-casing': 'Director · Carcasa exterior Cuña 2 aluminio cepillado',
  propulsor: 'Propulsión · Tubo central Ø172 aluminio, discos 3 mm, perfiles huecos, rueda Z100 cobre y piñones Z15',
  'propulsor-casing': 'Propulsión · Carcasa acero cepillado (visible bajo la bolsa ámbar) y tapas de engranajes',
  'propulsor-trasero': 'Propulsión · Caja trasera con 3 motores SEW L en pares y cajas angulares',
  'propulsor-trasero-tapa': 'Propulsión · Placa trasera CT6 azul marino y 4 escuadras en L (CT10) al casing',
  'propulsor-trasero-casing': 'Propulsión · Carcasa exterior azul marino caja trasera de motores',
  orugas: 'Propulsión · Oruga desmontable en estrella (banda caucho negro + bastidor anodizado)',
  bolsa: 'Propulsión · Bolsa toroidal ámbar translúcida (empuja contra el túnel y el reductor de fricción)',
  casing: 'Casing plegable · Módulo tipo obturador de cámara (geotela azul/naranjo + aros acero + pasadores)',
  muck: 'Extracción · Línea de agua Ø25 y manguera slurry 2" para bomba de diafragma sin hélice',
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

const MODEL_FILE = 'bicho-v4.glb';
const CONFIG_FILE = 'bicho-v4.config.json';

/**
 * Eleva cada material semántico "BICHO_*" del GLB a MeshPhysicalMaterial
 * con los mismos acabados de materials.ts / asiTieneQueSer.png (clearcoat,
 * aluminio cepillado, caucho con sheen, bolsa ámbar translúcida).
 */
function upgradeBichoMaterial(
  src: THREE.Material,
  model: BichoModel,
  isCuttableShell: boolean,
  target: Target
): THREE.Material {
  const cutPlanes = model.factory.getCutPlanes();
  const key = src.name.replace(/\s*\[.*\]$/, '');
  const isBag = key === 'BICHO_Bag' || target === 'bolsa';

  let m: THREE.Material;
  switch (key) {
    case 'BICHO_Navy':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: BRAND.navyBright,
        metalness: 0.55,
        roughness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
      });
      break;
    case 'BICHO_NavyFabric':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0x071654,
        metalness: 0.1,
        roughness: 0.6,
        sheen: 0.38,
        sheenColor: new THREE.Color(0x1f358a),
      });
      break;
    case 'BICHO_NavyWater':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0x0c2a9e,
        metalness: 0.48,
        roughness: 0.28,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
      });
      break;
    case 'BICHO_Orange':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: BRAND.orange,
        metalness: 0.35,
        roughness: 0.28,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      });
      break;
    case 'BICHO_Bronze':
    case 'BICHO_Copper':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0xd47f17,
        metalness: 0.9,
        roughness: 0.28,
        clearcoat: 0.3,
        clearcoatRoughness: 0.18,
      });
      break;
    case 'BICHO_BlackAnodized':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0x13161d,
        metalness: 0.58,
        roughness: 0.38,
        clearcoat: 0.65,
        clearcoatRoughness: 0.22,
      });
      break;
    case 'BICHO_Rubber':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0x181b22,
        metalness: 0,
        roughness: 0.58,
        sheen: 0.45,
        sheenColor: new THREE.Color(0x3a404f),
      });
      break;
    case 'BICHO_Gunmetal':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0x2d3240,
        metalness: 0.88,
        roughness: 0.3,
        clearcoat: 0.45,
        clearcoatRoughness: 0.18,
      });
      break;
    case 'BICHO_SteelCan':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0xa6acb8,
        metalness: 0.86,
        roughness: 0.34,
        clearcoat: 0.3,
        clearcoatRoughness: 0.18,
      });
      break;
    case 'BICHO_Aluminum':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0xc4c9d4,
        metalness: 0.85,
        roughness: 0.32,
        clearcoat: 0.24,
        clearcoatRoughness: 0.22,
      });
      break;
    case 'BICHO_Chrome':
      m = new THREE.MeshStandardMaterial({
        name: src.name,
        color: 0xe6e8f0,
        metalness: 0.96,
        roughness: 0.14,
      });
      break;
    case 'BICHO_UHMW':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0xbac0cb,
        metalness: 0.04,
        roughness: 0.46,
        clearcoat: 0.2,
      });
      break;
    case 'BICHO_WaterBlue':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0x0c2a9e,
        metalness: 0.48,
        roughness: 0.28,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
      });
      break;
    case 'BICHO_Bag':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: BRAND.orangeLight,
        metalness: 0.04,
        roughness: 0.26,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      break;
    case 'BICHO_Glass':
      m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: 0x454d5e,
        metalness: 0,
        roughness: 0.15,
        clearcoat: 0.8,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      break;
    default:
      m = src.clone();
      break;
  }

  const std = m as THREE.MeshStandardMaterial;
  if ('envMapIntensity' in std) std.envMapIntensity = 1.05;
  if (isCuttableShell) {
    m.clippingPlanes = cutPlanes;
    m.clipShadows = true;
    if (!isBag) m.side = THREE.DoubleSide;
  }
  // Evitar z-fighting entre la geotela de espesor cero y los aros metálicos del casing trasero
  if (target === 'casing' && (key === 'BICHO_NavyFabric' || key === 'BICHO_Orange')) {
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
  model.trackOwnedMaterial(m);
  return m;
}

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
        const m = upgradeBichoMaterial(src, model, isCuttableShell, t);
        clonedBySrc.set(src, m);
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
          mesh.renderOrder = t === 'bolsa' ? 6 : 2;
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
