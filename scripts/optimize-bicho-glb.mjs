#!/usr/bin/env node
/**
 * Agrupa las 2.207 piezas teseladas de "Ensamble 2 Copy.step" en grupos semánticos
 * animados y explotables — separando cada carcasa/lata exterior (*_Casing + Bolsa_Toroidal)
 * de los mecanismos internos detallados, conservando el 100 % de los materiales/colores
 * reales del archivo .step y comprimiendo con Meshopt para carga rápida en web / Vercel.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [, , inArg, outArg] = process.argv;
const inPath = path.resolve(inArg || 'public/models/bicho.glb');
const outPath = path.resolve(outArg || 'public/models/bicho.glb');

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const srcDoc = await io.read(inPath);
const srcScene = srcDoc.getRoot().listScenes()[0];

function getNodeBounds(node) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const visit = (n) => {
    const m = n.getMesh();
    if (m) {
      for (const p of m.listPrimitives()) {
        const pos = p.getAttribute('POSITION');
        if (!pos) continue;
        const bmin = pos.getMin([]);
        const bmax = pos.getMax([]);
        for (let i = 0; i < 3; i++) {
          min[i] = Math.min(min[i], bmin[i]);
          max[i] = Math.max(max[i], bmax[i]);
        }
      }
    }
    for (const c of n.listChildren()) visit(c);
  };
  visit(node);
  if (min[0] === Infinity) return null;
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
  };
}

// Ángulos exactos de las 5 estaciones de orugas en Ensamble 2 Copy.step (en coordenadas sim Rx +90°)
const TRACK_STATIONS_DEG = [270, 342, 54, 126, 198];
function nearestStation(cx, cz) {
  const ang = ((Math.atan2(-cz, cx) * 180) / Math.PI + 360) % 360;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < TRACK_STATIONS_DEG.length; i++) {
    const d = Math.abs(((ang - TRACK_STATIONS_DEG[i] + 540) % 360) - 180);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

const TRACK_SUBS = [
  'Banda 136 ranura 18',
  'Bastidor oruga plegado 1 mm',
  'Eje rueda exterior D10 tensable',
  'Tren oruga MOVIL',
];

/**
 * Clasifica cada cuerpo teselado usando su ruta exacta en el STEP (extras.stepPath, prod, solid).
 * Retorna null para omitir geometrías duplicadas coincidentes (p. ej. envolventes provisionales
 * superpuestas a las tuberías definitivas que provocarían z-fighting).
 */
function classifyNode(topName, node, b) {
  const ex = node.getExtras() || {};
  const stepPath = Array.isArray(ex.stepPath) ? ex.stepPath : [topName];
  const pathStr = stepPath.join(' / ');
  const prod = ex.prod || node.getName() || '';
  const solid = ex.solid || node.getName() || '';
  const [cx, cy, cz] = b.center;

  // 1. Bolsa Toroidal
  if (/^Bolsa Toroidal/i.test(topName)) return 'Bolsa_Toroidal';

  // 2. Tuberías continuas (omitir "Tuberias pasantes" que coinciden al 100 % con el tramo recto de las definitivas)
  if (/^Tuberias pasantes/i.test(topName)) return null;
  if (/^Tuberia (extraccion barro|agua)/i.test(topName)) return 'Tuberias_Slurry';

  // 3. Casing plegable trasero (5 módulos individuales + pasadores U1..U4)
  if (/^Casing$/i.test(topName)) {
    const sub = stepPath[1] || '';
    const modM = /^Modulo (\d+)/i.exec(sub);
    if (modM) return `Casing_Mod${modM[1]}`;
    const pasM = /^Pasadores U(\d+)/i.exec(sub);
    if (pasM) return `Casing_Mod${Math.min(5, Number(pasM[1]) + 1)}`;
    return 'Casing_Mod1';
  }

  // 4. Director Final (3 etapas cinemáticas, cada una dividida en Interior + Casing exterior)
  if (/^Director/i.test(topName)) {
    const stage = stepPath[1] || '';
    const part = stepPath[2] || prod;
    const isOuterCasing =
      /Casing/i.test(part) ||
      /Union lata/i.test(part) ||
      /Marcas horquilla/i.test(part) ||
      (/Izaje/i.test(part) && /LIFT|Texto/i.test(solid));

    if (/^A /i.test(stage)) return isOuterCasing ? 'Director_Base_Casing' : 'Director_Base';
    if (/^B /i.test(stage)) return isOuterCasing ? 'Director_M1_Casing' : 'Director_M1';
    if (/^C /i.test(stage)) return isOuterCasing ? 'Director_M2_Casing' : 'Director_M2';
    return 'Director_Base';
  }

  // 5. Cabezal Erosionador final (Rotor giratorio + Interior fijo + Carcasa lata exterior + calcomanías)
  if (/^Cabezal/i.test(topName)) {
    const sub = stepPath[1] || '';
    if (/^01 Cabezal|^02 Eje/i.test(sub) || /Corona m4 z64/i.test(prod)) {
      return 'Cabezal_Rotor';
    }
    const isOuterCasing =
      /Contenedor lata/i.test(prod) ||
      /Marcas de izaje/i.test(prod) ||
      /^08 Union lata/i.test(sub) ||
      /^(Tubo D500x2|Aro labio 3 mm|Soldadura filete 2 interior)/i.test(solid);
    return isOuterCasing ? 'Cabezal_Casing' : 'Cabezal_Interior';
  }

  // 6. Propulsor (incluye Reductor de fricción delantero, Caja motores trasera, 10 orugas y carcasa interior)
  if (/^Prop[uú]lsor/i.test(topName)) {
    const sub = stepPath[1] || '';
    if (/^Reductor de friccion/i.test(sub)) {
      const isOuter = /RF7/i.test(solid) || /Union RF7/i.test(pathStr);
      return isOuter ? 'Reductor_Casing' : 'Reductor_Delantero';
    }
    if (/^Motor L SEW/i.test(sub)) {
      return 'Reductor_Delantero';
    }
    if (/^Caja motores trasera/i.test(sub)) {
      const isOuter = /CT7/i.test(solid) || /Union CT7/i.test(pathStr);
      return isOuter ? 'CajaMotores_Casing' : 'CajaMotores_Trasera';
    }
    if (/^CT10 Uniones L/i.test(sub)) {
      return 'CajaMotores_Trasera';
    }
    if (/^Casing propulsor|^Union casing a perfiles|^Tapa engranajes/i.test(sub)) {
      return 'Propulsor_Casing';
    }
    if (TRACK_SUBS.some((s) => pathStr.includes(s))) {
      const station = nearestStation(cx, cz);
      return cy >= 0 ? `Oruga_F${station}` : `Oruga_R${station}`;
    }
    return 'Propulsor_Estructura';
  }

  return 'Fijo';
}

// Agrupar primitivas por (grupo semántico -> material STEP) para conservar 100 % los colores reales
const groups = new Map(); // groupName -> Map<matKey, { srcMat, prims[] }>
let skipped = 0;

const rootWrapper = srcScene.listChildren()[0];
const ens = rootWrapper.listChildren()[0] || rootWrapper;

for (const top of ens.listChildren()) {
  const topName = top.getName();
  const collect = (n) => {
    const m = n.getMesh();
    if (m) {
      const b = getNodeBounds(n);
      if (b) {
        const gName = classifyNode(topName, n, b);
        if (!gName) {
          skipped++;
        } else {
          if (!groups.has(gName)) groups.set(gName, new Map());
          const matMap = groups.get(gName);
          for (const p of m.listPrimitives()) {
            const sm = p.getMaterial();
            const mKey = sm ? sm.getName() || 'Default' : 'Default';
            if (!matMap.has(mKey)) matMap.set(mKey, { srcMat: sm, prims: [] });
            matMap.get(mKey).prims.push(p);
          }
        }
      }
    }
    for (const c of n.listChildren()) collect(c);
  };
  collect(top);
}

console.log(`Clasificados ${groups.size} grupos semánticos (omitidos ${skipped} duplicados coincidentes):`);

const outDoc = new Document();
const buf = outDoc.createBuffer();
const outScene = outDoc.createScene('BICHO');
const rootNode = outDoc.createNode('Ensamble_2_Copy');
outScene.addChild(rootNode);

// Clonar materiales por (grupo, material) o compartidos con sufijo si es carcasa,
// para que el simulador pueda ajustar opacidad de carcasas independientemente de las piezas internas.
const outMatCache = new Map();
function getOutMaterial(gName, mKey, srcMat) {
  const isShellGroup = /_Casing$|^Bolsa_Toroidal$/i.test(gName);
  const cacheKey = isShellGroup ? `${gName}::${mKey}` : `shared::${mKey}`;
  if (outMatCache.has(cacheKey)) return outMatCache.get(cacheKey);
  const m = outDoc.createMaterial(isShellGroup ? `${mKey} [${gName}]` : mKey);
  if (srcMat) {
    m.setBaseColorFactor(srcMat.getBaseColorFactor());
    m.setMetallicFactor(srcMat.getMetallicFactor());
    m.setRoughnessFactor(srcMat.getRoughnessFactor());
    m.setAlphaMode(srcMat.getAlphaMode());
    m.setDoubleSided(srcMat.getDoubleSided() || isShellGroup);
  } else {
    m.setBaseColorFactor([0.5, 0.5, 0.5, 1]);
    m.setMetallicFactor(0.6);
    m.setRoughnessFactor(0.4);
  }
  outMatCache.set(cacheKey, m);
  return m;
}

let totalDrawCalls = 0;
let rawTris = 0;

for (const [gName, matMap] of groups.entries()) {
  const mesh = outDoc.createMesh(gName);
  let gTris = 0;
  let gPrims = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [mKey, { srcMat, prims }] of matMap.entries()) {
    let totalVerts = 0;
    let totalIdx = 0;
    let hasNorm = true;
    for (const p of prims) {
      const pos = p.getAttribute('POSITION');
      const idx = p.getIndices();
      if (!pos || !idx) continue;
      totalVerts += pos.getCount();
      totalIdx += idx.getCount();
      if (!p.getAttribute('NORMAL')) hasNorm = false;
    }
    if (!totalVerts || !totalIdx) continue;

    const positions = new Float32Array(totalVerts * 3);
    const normals = hasNorm ? new Float32Array(totalVerts * 3) : null;
    const indices = new Uint32Array(totalIdx);

    let vOff = 0;
    let iOff = 0;
    for (const p of prims) {
      const pos = p.getAttribute('POSITION');
      const idx = p.getIndices();
      if (!pos || !idx) continue;
      const pArr = pos.getArray();
      positions.set(pArr, vOff * 3);
      for (let k = 1; k < pArr.length; k += 3) {
        if (pArr[k] < minY) minY = pArr[k];
        if (pArr[k] > maxY) maxY = pArr[k];
      }
      if (normals) normals.set(p.getAttribute('NORMAL').getArray(), vOff * 3);
      const iArr = idx.getArray();
      for (let k = 0; k < iArr.length; k++) indices[iOff + k] = iArr[k] + vOff;
      vOff += pos.getCount();
      iOff += idx.getCount();
    }

    const prim = outDoc
      .createPrimitive()
      .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buf))
      .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buf))
      .setMaterial(getOutMaterial(gName, mKey, srcMat));
    if (normals) {
      prim.setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buf));
    }
    mesh.addPrimitive(prim);
    totalDrawCalls++;
    gPrims++;
    gTris += totalIdx / 3;
    rawTris += totalIdx / 3;
  }

  const node = outDoc.createNode(gName).setMesh(mesh);
  rootNode.addChild(node);
  console.log(
    `  ${gName.padEnd(24)} mats=${String(gPrims).padStart(2)}  tris=${String(Math.round(gTris)).padStart(7)}  Y=[${minY.toFixed(3)}..${maxY.toFixed(3)}]`
  );
}

console.log(`\nSimplificando suavemente (${Math.round(rawTris)} tris) y comprimiendo con Meshopt …`);
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

await outDoc.transform(
  weld({ tolerance: 0.00025 }),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.55, error: 0.002 }),
  dedup(),
  prune(),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' })
);

let finalTris = 0;
for (const m of outDoc.getRoot().listMeshes()) {
  for (const p of m.listPrimitives()) finalTris += (p.getIndices()?.getCount() || 0) / 3;
}

await io.write(outPath, outDoc);
const mb = (fs.statSync(outPath).size / 1e6).toFixed(2);
console.log(`\n✓ ${outPath} (${mb} MB, ${Math.round(finalTris)} tris, ${groups.size} grupos, ${totalDrawCalls} draw calls)`);
