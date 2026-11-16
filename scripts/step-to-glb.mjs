#!/usr/bin/env node
/**
 * STEP (Fusion 360) → GLB para el simulador.
 *
 * Uso:
 *   npm run step:glb -- "ruta/Ensamble.step" [carpeta-salida]
 *
 * Genera en public/models/ (por defecto):
 *   bicho.glb            geometría en metros, con el árbol de componentes y sus nombres
 *   bicho.config.json    transformación sugerida y mapeo componente → pieza animada (editable)
 *
 * El simulador carga bicho.glb automáticamente si existe y reemplaza las piezas procedurales.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Document, NodeIO } from '@gltf-transform/core';
import { dedup, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';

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
const occt = await occtimportjs();
const result = occt.ReadStepFile(new Uint8Array(fs.readFileSync(input)), {
  linearUnit: 'meter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.0008,
  angularDeflection: 0.35,
});
if (!result.success) {
  console.error('No se pudo leer el STEP.');
  process.exit(1);
}
console.log(`  ${result.meshes.length} cuerpos teselados`);

// ---------------------------------------------------------------- documento glTF
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('BICHO');
const materials = new Map();
const matFor = (color) => {
  const key = color ? color.map((c) => c.toFixed(3)).join(',') : 'default';
  if (!materials.has(key)) {
    const m = doc.createMaterial(key).setMetallicFactor(0.6).setRoughnessFactor(0.4);
    if (color) m.setBaseColorFactor([color[0], color[1], color[2], 1]);
    materials.set(key, m);
  }
  return materials.get(key);
};

const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
const centers = []; // [nombre, centro] para detectar el frente

const meshNodes = result.meshes.map((m, i) => {
  const pos = new Float32Array(m.attributes.position.array);
  for (let k = 0; k < pos.length; k += 3)
    for (let a = 0; a < 3; a++) {
      bbox.min[a] = Math.min(bbox.min[a], pos[k + a]);
      bbox.max[a] = Math.max(bbox.max[a], pos[k + a]);
    }
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
    .setMaterial(matFor(m.color));
  if (m.attributes.normal)
    prim.setAttribute(
      'NORMAL',
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(m.attributes.normal.array)).setBuffer(buffer)
    );
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(m.index.array)).setBuffer(buffer));
  const mesh = doc.createMesh(m.name || `cuerpo_${i}`).addPrimitive(prim);
  const c = [0, 0, 0];
  for (let k = 0; k < pos.length; k += 3) for (let a = 0; a < 3; a++) c[a] += pos[k + a];
  centers.push([m.name || '', c.map((v) => v / (pos.length / 3))]);
  return { mesh, name: m.name || `cuerpo_${i}` };
});

const names = [];
const build = (n, depth) => {
  const node = doc.createNode(n.name || 'componente');
  if (depth <= 2 && n.name) names.push('  '.repeat(depth) + n.name);
  for (const mi of n.meshes || []) {
    const child = doc.createNode(meshNodes[mi].name).setMesh(meshNodes[mi].mesh);
    node.addChild(child);
  }
  for (const c of n.children || []) node.addChild(build(c, depth + 1));
  return node;
};
scene.addChild(build(result.root, 0));

console.log('Optimizando mallas …');
await MeshoptSimplifier.ready;
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.5, error: 0.0005 }), dedup());

const glbPath = path.join(outDir, 'bicho.glb');
await new NodeIO().write(glbPath, doc);
console.log(`  → ${glbPath} (${(fs.statSync(glbPath).size / 1e6).toFixed(1)} MB)`);

// ---------------------------------------------------------------- configuración sugerida
const size = bbox.max.map((v, a) => v - bbox.min[a]);
const axis = size.indexOf(Math.max(...size)); // eje largo de la máquina
const rot = axis === 0 ? [0, -90, 0] : axis === 1 ? [90, 0, 0] : [0, 0, 0];
// ¿el cabezal queda en el extremo negativo del eje largo? entonces girar 180°
const head = centers.find(([n]) => /cabezal|erosi|cutter/i.test(n));
const mid = (bbox.min[axis] + bbox.max[axis]) / 2;
let flip = false;
if (head) flip = head[1][axis] < mid;
if (axis === 0 && flip) rot[1] = 90;
if (axis === 1 && flip) rot[0] = -90;
if (axis === 2 && flip) rot[1] = 180;
// Tras la rotación, la cara trasera debe quedar en z = 0 y el eje centrado
const e = new THREE.Euler(...rot.map((d) => THREE.MathUtils.degToRad(d)));
const rb = new THREE.Box3();
for (const x of [bbox.min[0], bbox.max[0]])
  for (const y of [bbox.min[1], bbox.max[1]])
    for (const z of [bbox.min[2], bbox.max[2]]) rb.expandByPoint(new THREE.Vector3(x, y, z).applyEuler(e));
const rc = rb.getCenter(new THREE.Vector3());
const offset = [-rc.x, -rc.y, -rb.min.z].map((v) => +v.toFixed(4));
const cfg = {
  _ayuda:
    'scale: unidades → metros (el script ya exporta en metros). rotationDeg: deja el eje largo en +Z con el cabezal adelante. offset: traslada para que la cara trasera quede en z = 0. map: nombre de componente (o /regex/) → cabezal | cabezal-casing | direccion-base | cuna1 | cuna2 | reductor | propulsor | orugas | bolsa | casing | muck | fijo',
  scale: 1,
  rotationDeg: rot,
  offset,
  _largo_m: +size[axis].toFixed(3),
  _cabezal_detectado: head ? head[0] : null,
  map: {},
  keepMaterials: false,
};
const cfgPath = path.join(outDir, 'bicho.config.json');
if (!fs.existsSync(cfgPath)) {
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  console.log(`  → ${cfgPath} (plantilla)`);
} else {
  console.log(`  ${cfgPath} ya existe: no se sobrescribe.`);
}

console.log('\nComponentes encontrados (use estos nombres en "map"):');
console.log(names.join('\n'));
console.log(`\nEje largo: ${'XYZ'[axis]} (${size[axis].toFixed(2)} m). Cabezal ${head ? `detectado en "${head[0]}"` : 'no detectado por nombre'}.`);
