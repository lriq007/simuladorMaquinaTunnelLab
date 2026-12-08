#!/usr/bin/env node
/**
 * Agrupa las 3.661 piezas teseladas del STEP "Ensamble 2.step" en los 12 grupos
 * semánticos animados de B.I.C.H.O., fusiona mallas por grupo (~12 draw calls)
 * y simplifica para carga rápida en web / Vercel.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { dedup, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [, , inArg, outArg] = process.argv;
const inPath = path.resolve(inArg || 'public/models/bicho.glb');
const outPath = path.resolve(outArg || 'public/models/bicho.glb');

const srcDoc = await new NodeIO().read(inPath);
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

const TAN10 = Math.tan((10 * Math.PI) / 180);

function classifyChild(topName, nodeName, b) {
  const [cx, cy, cz] = b.center;
  if (topName === 'Reductor de friccion') {
    return cy >= 0 ? 'Reductor_Delantero' : 'Reductor_Trasero';
  }
  if (topName === 'Bolsa Toroidal') return 'Bolsa_Toroidal';
  if (topName === 'Propúlsor') {
    const r = Math.hypot(cx, cz);
    if (r < 0.05 || /Perfil hueco/i.test(nodeName)) {
      return 'Propulsor_Estructura';
    }
    // Patrón de 5 estaciones en coordenadas del simulador (Rx +90°: x_sim=cx, y_sim=-cz)
    const angSim = ((Math.atan2(-cz, cx) * 180) / Math.PI + 360) % 360;
    const station = Math.round(((angSim + 4) % 360) / 72) % 5;
    return cy >= 0 ? `Oruga_F${station}` : `Oruga_R${station}`;
  }
  if (topName.startsWith('Anillo de enlace casing')) return 'Casing_Enlace';
  if (topName === 'PLEGABLE') return 'Casing_Plegable';
  if (topName.startsWith('Tuberias pasantes')) return 'Tuberias_Slurry';

  if (topName === 'Cabezal Erosionador') {
    if (
      /Disco cabezal|Cola de pez|Rastra|Paleta|Eje 4140|Corona m4 z64|Anillo fijacion conico|Collar pesado|Collarin/i.test(
        nodeName
      )
    ) {
      return 'Cabezal_Rotor';
    }
    if (
      /Contenedor lata|Mamparo|Platina|Servomotor|Reductor PSF|Pinon|Apoyo cola|Manguera|Niple|Pasacable|Capuchon|Reten|V-ring|Anillo PTFE|Anillo de enlace|Anillo roscado|Anillo retencion|Tapa trasera|Suplementos/i.test(
        nodeName
      )
    ) {
      return 'Cabezal_Carcasa';
    }
    return cy >= 2.28 ? 'Cabezal_Rotor' : 'Cabezal_Carcasa';
  }

  if (topName === 'Director') {
    if (/^F1 |^F2 |^C8 /i.test(nodeName)) return 'Director_Servicios';
    if (/^A[0-9]|Engrasador M1/i.test(nodeName)) return 'Director_Base';
    if (/^E[0-9]/i.test(nodeName)) return 'Director_M2';
    if (/^C1 |^C9 |^C11 |^C12 |^C7 |Engrasador M2/i.test(nodeName)) return 'Director_M1';
    if (/C4-A2|C6-A4|D1o-B1o/i.test(nodeName)) return cy < 1.3 ? 'Director_Base' : 'Director_M1';
    if (/D1i-B1i/i.test(nodeName)) return cy < 1.3 ? 'Director_M1' : 'Director_M2';
    if (cy < 1.157) return 'Director_Base';
    const yPlane = 1.535 - cx * TAN10;
    return cy < yPlane ? 'Director_M1' : 'Director_M2';
  }

  return 'Fijo';
}

const groups = new Map();
const ens = srcScene.listChildren()[0].listChildren()[0]; // Ensamble 2
for (const top of ens.listChildren()) {
  const topName = top.getName();
  const collect = (n) => {
    const m = n.getMesh();
    if (m) {
      const b = getNodeBounds(n);
      if (b) {
        const gName = classifyChild(topName, n.getName(), b);
        if (!groups.has(gName)) groups.set(gName, []);
        for (const p of m.listPrimitives()) groups.get(gName).push(p);
      }
    }
    for (const c of n.listChildren()) collect(c);
  };
  collect(top);
}

const outDoc = new Document();
const buf = outDoc.createBuffer();
const outScene = outDoc.createScene('BICHO');
const rootNode = outDoc.createNode('Ensamble_2');
outScene.addChild(rootNode);

for (const [gName, prims] of groups.entries()) {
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
  const positions = new Float32Array(totalVerts * 3);
  const normals = hasNorm ? new Float32Array(totalVerts * 3) : null;
  const indices = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  let minY = Infinity;
  let maxY = -Infinity;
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

  const mat = outDoc.createMaterial(gName).setMetallicFactor(0.6).setRoughnessFactor(0.4);
  const prim = outDoc
    .createPrimitive()
    .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buf))
    .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buf))
    .setMaterial(mat);
  if (normals) {
    prim.setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buf));
  }
  const mesh = outDoc.createMesh(gName).addPrimitive(prim);
  const node = outDoc.createNode(gName).setMesh(mesh);
  rootNode.addChild(node);
  console.log(
    `  ${gName.padEnd(20)} prims=${String(prims.length).padStart(4)}  tris=${String(Math.round(totalIdx / 3)).padStart(7)}  Y=[${minY.toFixed(3)}..${maxY.toFixed(3)}]`
  );
}

console.log('\nSimplificando mallas …');
await MeshoptSimplifier.ready;
await outDoc.transform(
  weld({ tolerance: 0.0008 }),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.2, error: 0.015 }),
  dedup(),
  prune()
);

let finalTris = 0;
for (const m of outDoc.getRoot().listMeshes()) {
  for (const p of m.listPrimitives()) finalTris += (p.getIndices()?.getCount() || 0) / 3;
}
await new NodeIO().write(outPath, outDoc);
const mb = (fs.statSync(outPath).size / 1e6).toFixed(2);
console.log(`\n✓ ${outPath} (${mb} MB, ${Math.round(finalTris)} tris, ${groups.size} draw calls)`);
