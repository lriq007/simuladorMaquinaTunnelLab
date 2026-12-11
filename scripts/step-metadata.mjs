/**
 * Extrae el árbol completo de componentes, cuerpos sólidos y materiales RGB (AP214)
 * desde un archivo STEP de Fusion 360 en el mismo orden de recorrido que occt-import-js
 * (OpenCASCADE XCAF: subensambles hijos antes que sólidos directos; sólidos antes que shells).
 */

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Decodifica secuencias STEP \X\HH (Latin-1) a UTF-8 legible. */
export function decodeStepString(s) {
  return s
    .replace(/\\X\\([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/''/g, "'")
    .trim();
}

function extractStrings(args) {
  const out = [];
  const re = /'((?:[^']|'')*)'/g;
  let m;
  while ((m = re.exec(args)) !== null) out.push(decodeStepString(m[1]));
  return out;
}

function extractRefs(args) {
  const out = [];
  const re = /#(\d+)/g;
  let m;
  while ((m = re.exec(args)) !== null) out.push(Number(m[1]));
  return out;
}

/**
 * Parsea un STEP AP214 y retorna la lista ordenada de cuerpos (mismo orden que result.meshes
 * de occt-import-js), con stepPath, prod, solid, gtype y mat ({ name, rgb }).
 */
export function parseStepMetadata(stepText) {
  const flatText = stepText.replace(/\r?\n/g, '');
  const entities = new Map();
  const entRe = /#(\d+)=([A-Z0-9_]+)\((.*?)\);/g;
  let m;
  while ((m = entRe.exec(flatText)) !== null) {
    entities.set(Number(m[1]), { type: m[2], args: m[3] });
  }

  // 1. COLOUR_RGB
  const colors = new Map();
  for (const [eid, ent] of entities) {
    if (ent.type === 'COLOUR_RGB') {
      const strs = extractStrings(ent.args);
      const name = strs[0] || '';
      const commaIdx = ent.args.indexOf("',");
      const tail = commaIdx >= 0 ? ent.args.slice(commaIdx + 2) : ent.args;
      const nums = tail.match(/[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g)?.map(Number) || [];
      if (nums.length >= 3) {
        colors.set(eid, { name, rgb: [nums[0], nums[1], nums[2]] });
      }
    }
  }

  const colorMemo = new Map();
  const findColor = (eid, depth = 0) => {
    if (depth > 8 || !entities.has(eid)) return null;
    if (colors.has(eid)) return colors.get(eid);
    if (colorMemo.has(eid)) return colorMemo.get(eid);
    const ent = entities.get(eid);
    for (const r of extractRefs(ent.args)) {
      const c = findColor(r, depth + 1);
      if (c) {
        colorMemo.set(eid, c);
        return c;
      }
    }
    colorMemo.set(eid, null);
    return null;
  };

  // 2. STYLED_ITEM -> geometría
  const itemColor = new Map();
  for (const [, ent] of entities) {
    if (ent.type === 'STYLED_ITEM' || ent.type === 'OVER_RIDING_STYLED_ITEM') {
      const refs = extractRefs(ent.args);
      if (refs.length >= 2) {
        const target = refs[refs.length - 1];
        let col = null;
        for (let i = 0; i < refs.length - 1; i++) {
          col = findColor(refs[i]);
          if (col) break;
        }
        if (col) itemColor.set(target, col);
      }
    }
  }

  // 3. PRODUCT -> PRODUCT_DEFINITION_FORMATION -> PRODUCT_DEFINITION
  const prodName = new Map();
  for (const [eid, ent] of entities) {
    if (ent.type === 'PRODUCT') {
      const s = extractStrings(ent.args);
      prodName.set(eid, s.length > 1 ? s[1] : s[0] || String(eid));
    }
  }

  const pdfToProd = new Map();
  for (const [eid, ent] of entities) {
    if (ent.type === 'PRODUCT_DEFINITION_FORMATION') {
      for (const r of extractRefs(ent.args)) {
        if (prodName.has(r)) pdfToProd.set(eid, r);
      }
    }
  }

  const pdToProd = new Map();
  for (const [eid, ent] of entities) {
    if (ent.type === 'PRODUCT_DEFINITION') {
      for (const r of extractRefs(ent.args)) {
        if (pdfToProd.has(r)) pdToProd.set(eid, pdfToProd.get(r));
      }
    }
  }

  const pdsToPd = new Map();
  for (const [eid, ent] of entities) {
    if (ent.type === 'PRODUCT_DEFINITION_SHAPE') {
      for (const r of extractRefs(ent.args)) {
        if (pdToProd.has(r)) pdsToPd.set(eid, r);
      }
    }
  }

  const pdToSrs = new Map();
  for (const [, ent] of entities) {
    if (ent.type === 'SHAPE_DEFINITION_REPRESENTATION') {
      const refs = extractRefs(ent.args);
      if (refs.length >= 2 && pdsToPd.has(refs[0])) {
        const pd = pdsToPd.get(refs[0]);
        if (!pdToSrs.has(pd)) pdToSrs.set(pd, []);
        pdToSrs.get(pd).push(refs[1]);
      }
    }
  }

  const srRelated = new Map();
  const addRel = (a, b) => {
    if (!srRelated.has(a)) srRelated.set(a, []);
    srRelated.get(a).push(b);
  };
  for (const [, ent] of entities) {
    if (ent.type.includes('SHAPE_REPRESENTATION_RELATIONSHIP')) {
      const refs = extractRefs(ent.args);
      if (refs.length >= 2) {
        addRel(refs[0], refs[1]);
        addRel(refs[1], refs[0]);
      }
    }
  }

  // 4. NEXT_ASSEMBLY_USAGE_OCCURRENCE en orden de ID
  const pdChildren = new Map();
  const hasParent = new Set();
  const sortedIds = [...entities.keys()].sort((a, b) => a - b);
  for (const eid of sortedIds) {
    const ent = entities.get(eid);
    if (ent.type === 'NEXT_ASSEMBLY_USAGE_OCCURRENCE') {
      const pds = extractRefs(ent.args).filter((r) => pdToProd.has(r));
      if (pds.length >= 2) {
        if (!pdChildren.has(pds[0])) pdChildren.set(pds[0], []);
        pdChildren.get(pds[0]).push(pds[1]);
        hasParent.add(pds[1]);
      }
    }
  }

  const SOLID_TYPES = new Set(['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'FACETED_BREP']);
  const getPdGeoms = (pd) => {
    const visitedSr = new Set();
    const solids = [];
    const shells = [];
    const collectSr = (sr) => {
      if (visitedSr.has(sr) || !entities.has(sr)) return;
      visitedSr.add(sr);
      const ent = entities.get(sr);
      for (const r of extractRefs(ent.args)) {
        const rent = entities.get(r);
        if (!rent) continue;
        const isSolid = SOLID_TYPES.has(rent.type);
        const isShell = rent.type === 'SHELL_BASED_SURFACE_MODEL';
        if (isSolid || isShell) {
          const bname = extractStrings(rent.args)[0] || '';
          let col = itemColor.get(r) || null;
          if (!col) {
            outer: for (const sub of extractRefs(rent.args)) {
              if (itemColor.has(sub)) {
                col = itemColor.get(sub);
                break;
              }
              const sent = entities.get(sub);
              if (sent) {
                for (const sub2 of extractRefs(sent.args)) {
                  if (itemColor.has(sub2)) {
                    col = itemColor.get(sub2);
                    break outer;
                  }
                }
              }
            }
          }
          const rec = { solid: bname, mat: col, gtype: rent.type };
          if (isShell) shells.push(rec);
          else solids.push(rec);
        }
      }
      for (const nxt of srRelated.get(sr) || []) collectSr(nxt);
    };
    for (const sr of pdToSrs.get(pd) || []) collectSr(sr);
    return { solids, shells };
  };

  const roots = [...pdToProd.keys()].filter((pd) => !hasParent.has(pd));
  const flat = [];
  for (const rootPd of roots) {
    for (const topPd of pdChildren.get(rootPd) || []) {
      const topSolids = [];
      const topShells = [];
      const dfs = (pd, trail) => {
        const pname = prodName.get(pdToProd.get(pd)) || '';
        const cur = [...trail, pname];
        for (const c of pdChildren.get(pd) || []) dfs(c, cur);
        const { solids, shells } = getPdGeoms(pd);
        for (const s of solids) topSolids.push({ stepPath: cur, prod: pname, ...s });
        for (const s of shells) topShells.push({ stepPath: cur, prod: pname, ...s });
      };
      dfs(topPd, []);
      flat.push(...topSolids, ...topShells);
    }
  }
  return flat;
}

/**
 * Convierte el nombre y RGB sRGB de un material Fusion 360 en propiedades PBR glTF fieles al .step.
 */
export function pbrPropsForStepMaterial(matName, srgb, solidName = '') {
  const nm = matName || 'Default';
  let [r, g, b] = srgb && srgb.length >= 3 ? srgb : [0.63, 0.63, 0.63];
  let metallic = 0.55;
  let roughness = 0.4;
  let alpha = 1.0;
  let doubleSided = false;

  // Fusion exporta (0,0,0) para texturas procedurales de acero galvanizado:
  // usar tono real de acero galvanizado metálico para no renderizar negro sólido.
  if (/Acero galvanizado/i.test(nm) && r < 0.02 && g < 0.02 && b < 0.02) {
    [r, g, b] = [0.62, 0.65, 0.68];
    metallic = 0.82;
    roughness = 0.34;
  } else if (/Bolsa PVC/i.test(solidName)) {
    // Lona PVC gris-plata fiel al .step con acabado textil/PVC no metálico
    [r, g, b] = [0.65, 0.67, 0.7];
    metallic = 0.08;
    roughness = 0.46;
    doubleSided = true;
  } else if (/Aluminio/i.test(nm)) {
    metallic = 0.9;
    roughness = 0.28;
  } else if (/Acero.*Satinado/i.test(nm)) {
    metallic = 0.85;
    roughness = 0.32;
  } else if (/Acero.*Rugoso/i.test(nm)) {
    metallic = 0.78;
    roughness = 0.48;
  } else if (/Lat[oó]n/i.test(nm)) {
    metallic = 0.92;
    roughness = 0.22;
  } else if (/Cobre/i.test(nm)) {
    metallic = 0.92;
    roughness = 0.24;
  } else if (/Lona PVC/i.test(nm)) {
    metallic = 0.04;
    roughness = 0.58;
    doubleSided = true;
  } else if (/Caucho/i.test(nm)) {
    metallic = 0.02;
    roughness = 0.75;
  } else if (/translucido/i.test(nm)) {
    metallic = 0.05;
    roughness = 0.24;
    alpha = 0.48;
    doubleSided = true;
  } else if (/Pl[aá]stico|Superficie.*Mate/i.test(nm)) {
    metallic = 0.05;
    roughness = 0.62;
  } else if (/Nil[oó]n/i.test(nm)) {
    metallic = 0.02;
    roughness = 0.44;
  } else if (/Calcomania/i.test(nm)) {
    metallic = 0.04;
    roughness = 0.36;
  } else if (/PCB/i.test(nm)) {
    metallic = 0.14;
    roughness = 0.34;
  } else if (/Pintura.*Esmaltado|Opaque\(204/i.test(nm)) {
    metallic = 0.28;
    roughness = 0.24;
  } else if (/^DIR /i.test(nm)) {
    metallic = 0.45;
    roughness = 0.32;
  }

  return {
    name: /Bolsa PVC/i.test(solidName) ? 'Bolsa PVC 0.4mm' : nm,
    baseColorFactor: [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b), alpha],
    metallicFactor: metallic,
    roughnessFactor: roughness,
    alphaMode: alpha < 0.99 ? 'BLEND' : 'OPAQUE',
    doubleSided,
  };
}
