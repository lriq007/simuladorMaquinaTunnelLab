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
 * Resuelve el material PBR glTF para cada cuerpo de "Ensamble 2 Copy.step"
 * siguiendo exactamente el diseño oficial B.I.C.H.O. (asiTieneQueSer.png / materials.ts):
 * - Cabezal frontal: disco negro anodizado + 12 rastras y cola de pez naranjo B.I.C.H.O. + eje cromo
 * - Carcasas exteriores principales: azul marino metálico profundo (#04137a) con clearcoat + labios cromo
 * - Director: Cuña 2 delantera aluminio cepillado (#c9ccd4) · Cuña 1 intermedia naranjo (#ef8b01) · Base azul marino + collar gunmetal
 * - Propulsión: bolsa toroidal ámbar translúcida (#ffa21f, α=0.38) dejando ver el casing acero cepillado,
 *   10 orugas caucho negro con bastidor anodizado oscuro, tubo Ø172 aluminio, Z100 cobre y motores SEW naranjos
 * - Casing trasero plegable: geotela azul marino con franja central naranja, aros acero cepillado y pasadores bronce
 *
 * Los nombres prefijados con "BICHO_" permiten que assetSwap.ts eleve cada material glTF a
 * MeshPhysicalMaterial (clearcoat, brushed roughnessMap, rubber sheen, bolsa translúcida) sin perder
 * ninguna de las 2.207 piezas reales del STEP.
 */
export function pbrPropsForStepPart(meta) {
  const matName = meta?.mat?.name || 'Default';
  const solid = meta?.solid || '';
  const prod = meta?.prod || '';
  const top = meta?.stepPath?.[0] || '';
  const sub = meta?.stepPath?.[1] || '';

  const make = (name, [r, g, b], metallic, roughness, alpha = 1.0, doubleSided = false) => ({
    name,
    baseColorFactor: [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b), alpha],
    metallicFactor: metallic,
    roughnessFactor: roughness,
    alphaMode: alpha < 0.99 ? 'BLEND' : 'OPAQUE',
    doubleSided,
  });

  // --- Paleta oficial unificada B.I.C.H.O. (4 familias coherentes: Azul Marino · Naranjo/Ámbar · Aluminio/Cromo · Negro/Gunmetal) ---
  const NAVY = [0.016, 0.075, 0.478]; // #04137a — BRAND.navyBright metálico profundo
  const NAVY_WATER = [0.045, 0.165, 0.62]; // #0c2a9e — misma familia azul marino para tubería/manifold agua
  const NAVY_FABRIC = [0.028, 0.086, 0.33]; // #071654 — geotela reforzada azul marino
  const ORANGE = [0.937, 0.545, 0.004]; // #ef8b01 — BRAND.orange
  const ORANGE_LIGHT = [1.0, 0.635, 0.122]; // #ffa21f — BRAND.orangeLight (bolsa toroidal translúcida)
  const BRONZE = [0.831, 0.498, 0.09]; // #d47f17 — bronce-dorado armonizado con #ef8b01 (engranajes Z64/Z76/Z100)
  const BLACK_ANODIZED = [0.067, 0.075, 0.094]; // #111318 — disco cabezal y bastidores anodizados
  const RUBBER = [0.086, 0.094, 0.118]; // #16181e — bandas de oruga caucho mate, sellos, cables
  const GUNMETAL = [0.169, 0.188, 0.235]; // #2b303c — esqueletos, cajas angulares, collares, slurry
  const STEEL_CAN = [0.651, 0.675, 0.722]; // #a6acb8 — casing metálico propulsor visible bajo la bolsa
  const ALUMINUM = [0.769, 0.788, 0.831]; // #c4c9d4 — aluminio cepillado (Cuña 2, tubo Ø172, mamparos, aros)
  const CHROME = [0.894, 0.906, 0.937]; // #e4e7ef — ejes, labios, rodamientos, 66 bolas, toda la tornillería
  const UHMW = [0.722, 0.741, 0.784]; // #b8bdc8 — 60 rodillos UHMW gris satinado

  // --- 1. Bolsa toroidal PVC (membrana ámbar translúcida para ver el propulsor y las orugas adentro) ---
  if (/Bolsa PVC/i.test(solid)) {
    return make('BICHO_Bag', ORANGE_LIGHT, 0.04, 0.26, 0.38, false);
  }
  if (/Piton de inflado/i.test(solid)) {
    return make('BICHO_Chrome', CHROME, 0.96, 0.14);
  }

  // --- 2. Casing plegable trasero (5 módulos tipo obturador: geotela azul marino + franja central naranja + aros aluminio) ---
  if (/^Casing$/i.test(top)) {
    if (/Lona PVC/i.test(matName) || /^Lona/i.test(solid)) {
      if (/^Modulo 3\b/i.test(sub)) {
        return make('BICHO_Orange', ORANGE, 0.25, 0.4, 1.0, true);
      }
      return make('BICHO_NavyFabric', NAVY_FABRIC, 0.1, 0.62, 1.0, true);
    }
    if (/Lat[oó]n|Pasador/i.test(matName + ' ' + solid)) {
      return make('BICHO_Bronze', BRONZE, 0.9, 0.28);
    }
    return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
  }

  // --- 3. Calcomanías LIFT / FORK (naranjo B.I.C.H.O. + texto negro) ---
  if (/Calcomania texto negro/i.test(matName)) {
    return make('BICHO_BlackAnodized', BLACK_ANODIZED, 0.1, 0.55);
  }
  if (/Calcomania amarilla|Calcomania roja/i.test(matName)) {
    return make('BICHO_Orange', ORANGE, 0.35, 0.3);
  }

  // --- 4. Líneas de fluidos (agua Ø25 en azul marino B.I.C.H.O. + slurry 2" en gunmetal) ---
  if (/Tuberia agua|Manguera agua|Manifold agua|Riel de distribucion|Inyector/i.test(solid + ' ' + prod)) {
    return make('BICHO_NavyWater', NAVY_WATER, 0.5, 0.28);
  }
  if (/Tuberia extraccion barro|Manguera barro|Niple extraccion|Capuchon colador/i.test(solid + ' ' + prod)) {
    return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
  }

  // --- 5. Cabezal Erosionador ---
  if (/^Cabezal/i.test(top)) {
    // Carcasa exterior lata 0,8 mm y cápsula de barro D500x2: Azul marino metálico con clearcoat
    if (/Contenedor lata|Tubo D500x2|Soldadura filete 2/i.test(prod + ' ' + solid)) {
      return make('BICHO_Navy', NAVY, 0.55, 0.32, 1.0, true);
    }
    if (/Aro labio/i.test(solid)) {
      return make('BICHO_Chrome', CHROME, 0.96, 0.14, 1.0, true);
    }
    if (/Anillo PTFE/i.test(prod)) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.85, 0.34, 1.0, true);
    }
    // Disco frontal y 4 paletas: Negro anodizado; 12 rastras + cola de pez: Naranjo B.I.C.H.O.
    if (/^01 Cabezal/i.test(sub)) {
      if (/Rastra|Cola de pez/i.test(solid + ' ' + prod)) {
        return make('BICHO_Orange', ORANGE, 0.35, 0.3);
      }
      return make('BICHO_BlackAnodized', BLACK_ANODIZED, 0.58, 0.38);
    }
    // Eje 4140 + Brida: Cromo cepillado; collarines: aluminio satinado
    if (/^02 Eje/i.test(sub)) {
      if (/Eje|Brida/i.test(solid + ' ' + prod) && !/Soldadura/i.test(solid)) {
        return make('BICHO_Chrome', CHROME, 0.96, 0.14);
      }
      return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
    }
    // Transmisión Cabezal: 2× Servos SEW naranjos + Reductor PSF gunmetal + Corona Z64 / piñones Z20 bronce-dorado
    if (/Reductor PSF/i.test(prod)) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
    }
    if (/Opaque\(204/i.test(matName) || /Servomotor/i.test(prod)) {
      return make('BICHO_Orange', ORANGE, 0.35, 0.3);
    }
    if (/Corona m4|Pinon m4/i.test(prod + ' ' + solid)) {
      return make('BICHO_Bronze', BRONZE, 0.9, 0.28);
    }
    if (/Rastrillo/i.test(prod + ' ' + solid)) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.32);
    }
    // Nodo sensores: caja humo translúcida + Arduino azul marino + IMU naranjo
    if (/translucido/i.test(matName)) {
      return make('BICHO_Glass', GUNMETAL, 0.05, 0.2, 0.34, true);
    }
    if (/PCB azul/i.test(matName)) {
      return make('BICHO_NavyWater', NAVY_WATER, 0.25, 0.34);
    }
    if (/PCB morado/i.test(matName)) {
      return make('BICHO_Orange', ORANGE, 0.25, 0.34);
    }
    // Toda la tornillería, pernos M6, rodamientos y cáncamos: cromo uniforme
    if (/Rodamiento|Cancamo|Pernos M6|^M6x/i.test(prod + ' ' + solid + ' ' + sub) || /^08 Union lata/i.test(sub)) {
      return make('BICHO_Chrome', CHROME, 0.96, 0.14);
    }
    if (/Caucho|negro/i.test(matName)) {
      return make('BICHO_Rubber', RUBBER, 0.0, 0.58);
    }
    if (/Esqueleto 20x20|Pletina anclaje/i.test(prod + ' ' + solid)) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
    }
    return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
  }

  // --- 6. Director Final (Cuña 2 aluminio satinado · Cuña 1 naranjo metálico · Base azul marino + collar gunmetal) ---
  if (/^Director/i.test(top)) {
    // Toda la tornillería M10, pasadores, remaches y cáncamos en cromo limpio (sin puntos azules/naranjos sueltos)
    if (/Union lata|Cancamo|M10|pasadores/i.test(prod + ' ' + solid)) {
      return make('BICHO_Chrome', CHROME, 0.96, 0.15);
    }
    // Servos SEW del Director: Motor naranjo + reductor gunmetal + eje cromo
    if (/C5-A3 Servo SEW/i.test(prod)) {
      if (/Reductor/i.test(solid)) return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
      if (/^Eje/i.test(solid)) return make('BICHO_Chrome', CHROME, 0.96, 0.14);
      return make('BICHO_Orange', ORANGE, 0.35, 0.3);
    }
    // Coronas Z76 y piñones Z14: bronce-dorado armonizado con el naranjo B.I.C.H.O.
    if (/Corona|Pinon/i.test(prod + ' ' + solid)) {
      return make('BICHO_Bronze', BRONZE, 0.9, 0.28);
    }
    // Bolas de rodamiento (2×66) y anillos exteriores de giro: cromo brillante
    if (/DIR comprado/i.test(matName) || /^Bola\b/i.test(solid)) {
      return make('BICHO_Chrome', CHROME, 0.96, 0.12);
    }
    // Esqueleto 20×20×2 y anillos de enlace entre tramos: gunmetal oscuro
    if (/DIR tiras|DIR enlace/i.test(matName)) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
    }
    // Tramo B — Cuña 1 (M1): Naranjo metálico B.I.C.H.O. con clearcoat
    if (/DIR gira M1/i.test(matName)) {
      return make('BICHO_Orange', ORANGE, 0.35, 0.3);
    }
    // Tramo C — Cuña 2 (M2): Aluminio satinado brillante
    if (/DIR gira M2/i.test(matName)) {
      return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
    }
    // Tramo A — Base fija: Azul marino metálico profundo con clearcoat
    if (/DIR fijo/i.test(matName)) {
      if (/^A1 placa/i.test(solid)) return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
      return make('BICHO_Navy', NAVY, 0.55, 0.32);
    }
    return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
  }

  // --- 7. Propulsor (Reductor de fricción + 10 Orugas en estrella + Transmisión central + Caja trasera) ---
  if (/^Prop[uú]lsor/i.test(top)) {
    // Collares exteriores RF7 (unión al Director) y CT7/CT6 (caja trasera de motores): Azul marino metálico
    if (/RF7 Casing|CT7 Casing|^CT6\b/i.test(solid)) {
      return make('BICHO_Navy', NAVY, 0.55, 0.32, 1.0, true);
    }
    // 5 franjas de carcasa del propulsor y tapas de engranajes: Acero cepillado (brilla bajo la bolsa ámbar)
    if (/^Casing propulsor|^Tapa engranajes/i.test(sub)) {
      return make('BICHO_SteelCan', STEEL_CAN, 0.86, 0.34, 1.0, true);
    }
    // Reductor de fricción: 60 rodillos UHMW gris satinado + ejes y tiras RF5 gunmetal + discos aluminio
    if (/RF4 Rodillo UHMW/i.test(solid)) {
      return make('BICHO_UHMW', UHMW, 0.04, 0.46);
    }
    if (/Reductor de friccion/i.test(sub) && (/^RF4 Eje|^RF5 Tira/i.test(solid))) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
    }
    // 6 Motores SEW L (3 delanteros + 3 traseros): Motor naranjo + caja angular gunmetal + eje cromo
    if (/Motor SEW/i.test(solid)) {
      return make('BICHO_Orange', ORANGE, 0.35, 0.3);
    }
    if (/Caja angular SEW|Caja angular comprada|^CT5 Tira/i.test(solid)) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
    }
    if (/Eje salida|Cancamo|ST4\.8|^L2 M6/i.test(solid)) {
      return make('BICHO_Chrome', CHROME, 0.96, 0.14);
    }
    // 10 Orugas en estrella: Banda caucho negro + Bastidor negro anodizado + Ruedas cromo + Detalles naranjos
    if (/Banda REFERENCIAL|Banda 136/i.test(solid + ' ' + prod)) {
      return make('BICHO_Rubber', RUBBER, 0.0, 0.58);
    }
    if (/Bastidor oruga/i.test(solid + ' ' + prod)) {
      return make('BICHO_BlackAnodized', BLACK_ANODIZED, 0.58, 0.38);
    }
    if (/Perno gancho|Tornillo M3x6|Tope tensor|Travesano|Soporte central|lengueta/i.test(solid)) {
      return make('BICHO_Orange', ORANGE, 0.35, 0.32);
    }
    if (/Rodamiento 6000|Rodamiento con brida|Pinon motriz|Rodillo tensor/i.test(solid)) {
      return make('BICHO_Chrome', CHROME, 0.96, 0.15);
    }
    // Transmisión central: Tubo Ø172 aluminio + Rueda Z100 bronce-dorado + 5 Piñones Z15 naranjo
    if (/Tubo central alu|Mamparo estrella|Anillo (ext|int)|Bloque deslizante|^CT1\b|^CT8\b|Escuadra/i.test(solid)) {
      return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
    }
    if (/Rueda central|Adaptador/i.test(solid) || /Lat[oó]n/i.test(matName)) {
      return make('BICHO_Bronze', BRONZE, 0.9, 0.28);
    }
    if (/Pinon motor|Pinon.*bahia|^Pinon\b|Chaveta|Munon pinon/i.test(solid)) {
      return make('BICHO_Orange', ORANGE, 0.38, 0.3);
    }
    if (/Pl[aá]stico.*negro|Casquillo|Reten|Perno M5|Tornillo tensor|Contratuerca|Prisionero/i.test(matName + ' ' + solid)) {
      return make('BICHO_Rubber', RUBBER, 0.05, 0.62);
    }
    if (/Perfil hueco/i.test(prod)) {
      return make('BICHO_Gunmetal', GUNMETAL, 0.88, 0.3);
    }
    return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
  }

  return make('BICHO_Aluminum', ALUMINUM, 0.86, 0.32);
}
