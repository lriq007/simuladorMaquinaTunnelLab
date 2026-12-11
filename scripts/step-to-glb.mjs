#!/usr/bin/env node
/**
 * STEP (Fusion 360) → GLB intermedio fiel para el simulador.
 *
 * Uso:
 *   npm run step:glb -- "ruta/Ensamble.step" [carpeta-salida]
 *
 * Genera en public/models/ (por defecto):
 *   bicho.glb            geometría en metros, con árbol completo, materiales reales del STEP
 *                        y metadatos exactos por cuerpo (stepPath, prod, solid, matName).
 *   bicho.config.json    transformación sugerida y mapeo componente → pieza animada (no sobrescribe).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Document, NodeIO } from '@gltf-transform/core';
import * as THREE from 'three';
import { parseStepMetadata, pbrPropsForStepMaterial } from './step-metadata.mjs';

const require = createRequire(import.meta.url);
const occtimportjs = require('occt-import-js');

const [, , input, outDirArg] = process.argv;
if (!input) {
  console.error('Uso: npm run step:glb -- "Ensamble.step" [public/models]');
  process.exit(1);
}
const outDir = path.resolve(outDirArg || 'public/models');
fs.mkdirSync(outDir, { recursive: true });

console.log(`Leyendo ${input} …`);
const rawBytes = fs.readFileSync(input);
const stepMeta = parseStepMetadata(rawBytes.toString('latin1'));
console.log(`  Metadatos STEP extraídos: ${stepMeta.length} cuerpos con árbol y color`);

const occt = await occtimportjs();
const result = occt.ReadStepFile(new Uint8Array(rawBytes), {
  linearUnit: 'meter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.0008,
  angularDeflection: 0.35,
});
if (!result.success) {
  console.error('No se pudo leer el STEP.');
  process.exit(1);
}
console.log(`  ${result.meshes.length} cuerpos teselados por OCCT`);
const metaAligned = stepMeta.length === result.meshes.length;
if (!metaAligned) {
  console.warn(`  Aviso: metadatos STEP (${stepMeta.length}) != mallas OCCT (${result.meshes.length}); usando solo datos OCCT.`);
}

// ---------------------------------------------------------------- documento glTF
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('BICHO');
const materials = new Map();

const matFor = (meta, fallbackColor) => {
  const matName = meta?.mat?.name || (fallbackColor ? fallbackColor.map((c) => c.toFixed(3)).join(',') : 'Default');
  const solidName = meta?.solid || '';
  const key = /Bolsa PVC/i.test(solidName) ? 'Bolsa PVC 0.4mm' : matName;
  if (!materials.has(key)) {
    const props = meta?.mat
      ? pbrPropsForStepMaterial(meta.mat.name, meta.mat.rgb, solidName)
      : {
          name: key,
          baseColorFactor: fallbackColor ? [fallbackColor[0], fallbackColor[1], fallbackColor[2], 1] : [0.35, 0.35, 0.35, 1],
          metallicFactor: 0.6,
          roughnessFactor: 0.4,
          alphaMode: 'OPAQUE',
          doubleSided: false,
        };
    const m = doc
      .createMaterial(props.name)
      .setBaseColorFactor(props.baseColorFactor)
      .setMetallicFactor(props.metallicFactor)
      .setRoughnessFactor(props.roughnessFactor)
      .setAlphaMode(props.alphaMode)
      .setDoubleSided(props.doubleSided);
    materials.set(key, m);
  }
  return materials.get(key);
};

const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
const centers = [];

const meshNodes = result.meshes.map((m, i) => {
  const pos = new Float32Array(m.attributes.position.array);
  for (let k = 0; k < pos.length; k += 3) {
    for (let a = 0; a < 3; a++) {
      bbox.min[a] = Math.min(bbox.min[a], pos[k + a]);
      bbox.max[a] = Math.max(bbox.max[a], pos[k + a]);
    }
  }
  const meta = metaAligned ? stepMeta[i] : null;
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
    .setMaterial(matFor(meta, m.color));
  if (m.attributes.normal) {
    prim.setAttribute(
      'NORMAL',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(m.attributes.normal.array)).setBuffer(buffer)
    );
  }
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(m.index.array)).setBuffer(buffer));
  const meshName = meta?.solid || m.name || `cuerpo_${i}`;
  const mesh = doc.createMesh(meshName).addPrimitive(prim);
  const c = [0, 0, 0];
  for (let k = 0; k < pos.length; k += 3) for (let a = 0; a < 3; a++) c[a] += pos[k + a];
  centers.push([m.name || meta?.prod || '', c.map((v) => v / (pos.length / 3))]);
  return { mesh, name: meshName, meta };
});

const names = [];
const build = (n, depth) => {
  const node = doc.createNode(n.name || 'componente');
  if (depth <= 2 && n.name) names.push('  '.repeat(depth) + n.name);
  for (const mi of n.meshes || []) {
    const info = meshNodes[mi];
    const child = doc.createNode(info.name).setMesh(info.mesh);
    if (info.meta) {
      child.setExtras({
        stepPath: info.meta.stepPath,
        prod: info.meta.prod,
        solid: info.meta.solid,
        matName: info.meta.mat?.name || null,
        gtype: info.meta.gtype,
      });
    }
    node.addChild(child);
  }
  for (const c of n.children || []) node.addChild(build(c, depth + 1));
  return node;
};
scene.addChild(build(result.root, 0));

const glbPath = path.join(outDir, 'bicho.glb');
await new NodeIO().write(glbPath, doc);
console.log(`  → ${glbPath} (${(fs.statSync(glbPath).size / 1e6).toFixed(1)} MB, ${materials.size} materiales STEP)`);

// ---------------------------------------------------------------- configuración sugerida
const size = bbox.max.map((v, a) => v - bbox.min[a]);
const axis = size.indexOf(Math.max(...size));
const rot = axis === 0 ? [0, -90, 0] : axis === 1 ? [90, 0, 0] : [0, 0, 0];
const head = centers.find(([n]) => /cabezal|erosi|cutter/i.test(n));
const mid = (bbox.min[axis] + bbox.max[axis]) / 2;
let flip = false;
if (head) flip = head[1][axis] < mid;
if (axis === 0 && flip) rot[1] = 90;
if (axis === 1 && flip) rot[0] = -90;
if (axis === 2 && flip) rot[1] = 180;
const e = new THREE.Euler(...rot.map((d) => THREE.MathUtils.degToRad(d)));
const rb = new THREE.Box3();
for (const x of [bbox.min[0], bbox.max[0]])
  for (const y of [bbox.min[1], bbox.max[1]])
    for (const z of [bbox.min[2], bbox.max[2]]) rb.expandByPoint(new THREE.Vector3(x, y, z).applyEuler(e));
const rc = rb.getCenter(new THREE.Vector3());
const offset = [-rc.x, -rc.y, -rb.min.z].map((v) => +v.toFixed(4));
const cfg = {
  _ayuda:
    'scale: unidades → metros. rotationDeg: deja el eje largo en +Z con el cabezal adelante. offset: traslada para que la cara trasera quede en z = 0.',
  scale: 1,
  rotationDeg: rot,
  offset,
  _largo_m: +size[axis].toFixed(3),
  _cabezal_detectado: head ? head[0] : null,
  map: {},
  keepMaterials: true,
};
const cfgPath = path.join(outDir, 'bicho.config.json');
if (!fs.existsSync(cfgPath)) {
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  console.log(`  → ${cfgPath} (plantilla)`);
} else {
  console.log(`  ${cfgPath} ya existe: no se sobrescribe.`);
}

console.log('\nComponentes encontrados:');
console.log(names.join('\n'));
console.log(`\nEje largo: ${'XYZ'[axis]} (${size[axis].toFixed(2)} m).`);
