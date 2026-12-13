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
 * con la paleta oficial de marca B.I.C.H.O. / Tunnel LAB:
 * - Color principal: Azul marino / azul cobalto industrial (#0d237a / #163cb5)
 * - Color secundario: Naranjo B.I.C.H.O. (#ef8b01 / #d97200)
 * - Detalles: Negro mate/grafito (#181b22 / #262c36) y gris acero/aluminio satinado (#7e8694 / #9ca4b2)
 * Conserva la geometría y diferenciación mecánica de las 2.207 piezas reales del .step,
 * evitando cualquier aspecto blanco o quemado.
 */
export function pbrPropsForStepPart(meta) {
  const matName = meta?.mat?.name || 'Default';
  const solid = meta?.solid || '';
  const prod = meta?.prod || '';
  const pathStr = Array.isArray(meta?.stepPath) ? meta.stepPath.join(' / ') : '';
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

  // --- Paleta B.I.C.H.O. (Azul principal · Naranjo secundario · Negro y Gris detalles) ---
  const BLUE_NAVY = [0.08, 0.21, 0.62]; // #14369e — azul marino principal (carcasas exteriores)
  const BLUE_BOLSA = [0.06, 0.16, 0.48]; // #0f297a — azul marino mate profundo (bolsa PVC)
  const BLUE_ROYAL = [0.12, 0.32, 0.8]; // #1f52cc — azul cobalto vivo (disco, M1, bastidores, eje)
  const BLUE_BRIGHT = [0.16, 0.48, 0.92]; // #297aeb — azul acento (piñones Z15, agua, PCB)
  const ORANGE_MAIN = [0.95, 0.48, 0.03]; // #f27a08 — naranjo oficial B.I.C.H.O.
  const ORANGE_DEEP = [0.88, 0.42, 0.03]; // #e06b08 — naranjo industrial (enlaces, lona trasera)
  const ORANGE_BRONZE = [0.88, 0.56, 0.14]; // #e08f24 — bronce-naranjo metálico (Z100, pasadores)
  const BLACK_RUBBER = [0.11, 0.12, 0.15]; // #1c1f26 — caucho / negro mate (orugas, sellos, cables)
  const BLACK_CHARCOAL = [0.18, 0.2, 0.25]; // #2e3340 — acero pavonado / grafito (esqueletos, cajas, corona)
  const GRAY_GUNMETAL = [0.29, 0.32, 0.38]; // #4a5261 — tapas mecánicas, slurry, perfiles
  const GRAY_STEEL = [0.54, 0.58, 0.64]; // #8a94a3 — acero satinado mecanizado (placas, aros, ejes)
  const GRAY_ALU = [0.66, 0.7, 0.76]; // #a8b3c2 — aluminio cepillado (tubo Ø172, bloques, rodamientos)
  const GRAY_LIGHT = [0.74, 0.77, 0.81]; // #bdc4cf — rodillos UHMW, detalles claros (nunca blanco)

  // --- 1. Bolsa toroidal PVC (principal azul marino mate industrial) ---
  if (/Bolsa PVC/i.test(solid)) {
    return make('Bolsa PVC Azul BICHO', BLUE_BOLSA, 0.05, 0.66, 1.0, true);
  }
  if (/Piton de inflado/i.test(solid)) {
    return make('Válvula Acero Gris', GRAY_ALU, 0.75, 0.32);
  }

  // --- 2. Casing plegable trasero (5 módulos: lona naranjo + aros acero gris + pasadores bronce-naranjo) ---
  if (/^Casing$/i.test(top)) {
    if (/Lona PVC/i.test(matName) || /^Lona/i.test(solid)) {
      return make('Lona PVC Naranjo BICHO', ORANGE_DEEP, 0.04, 0.68, 1.0, true);
    }
    if (/Lat[oó]n|Pasador/i.test(matName + ' ' + solid)) {
      return make('Pasador Bronce Naranjo', ORANGE_BRONZE, 0.78, 0.28);
    }
    return make('Acero Galvanizado Gris', GRAY_STEEL, 0.62, 0.4);
  }

  // --- 3. Calcomanías LIFT / FORK (naranjo + texto negro) ---
  if (/Calcomania texto negro/i.test(matName)) {
    return make('Calcomanía Texto Negro', [0.06, 0.07, 0.09], 0.04, 0.5);
  }
  if (/Calcomania amarilla|Calcomania roja/i.test(matName)) {
    return make('Calcomanía Naranjo BICHO', ORANGE_MAIN, 0.06, 0.42);
  }

  // --- 4. Líneas de fluidos (agua azul + slurry gris oscuro) ---
  if (/Tuberia agua|Manguera agua|Manifold agua|Riel de distribucion|Inyector/i.test(solid + ' ' + prod)) {
    return make('Línea Agua Azul', BLUE_BRIGHT, 0.26, 0.36);
  }
  if (/Tuberia extraccion barro|Manguera barro|Niple extraccion|Capuchon colador/i.test(solid + ' ' + prod)) {
    return make('Línea Slurry Grafito', GRAY_GUNMETAL, 0.45, 0.42);
  }

  // --- 5. Cabezal Erosionador ---
  if (/^Cabezal/i.test(top)) {
    // Carcasa exterior lata 0,8 mm y tubo D500x2: Azul marino principal
    if (/Contenedor lata|Tubo D500x2|Soldadura filete 2/i.test(prod + ' ' + solid)) {
      return make('Carcasa Azul Marino BICHO', BLUE_NAVY, 0.26, 0.36, 1.0, true);
    }
    if (/Aro labio/i.test(solid)) {
      return make('Aro Acero Gris', GRAY_STEEL, 0.62, 0.38, 1.0, true);
    }
    if (/Anillo PTFE/i.test(prod)) {
      return make('Sello PTFE Grafito', GRAY_GUNMETAL, 0.05, 0.55, 1.0, true);
    }
    // Disco frontal y 4 paletas: Azul cobalto vivo; 12 rastras + cola de pez: Naranjo B.I.C.H.O.
    if (/^01 Cabezal/i.test(sub)) {
      if (/Rastra|Cola de pez/i.test(solid + ' ' + prod)) {
        return make('Rastras Naranjo BICHO', ORANGE_MAIN, 0.22, 0.34);
      }
      return make('Disco Cabezal Azul BICHO', BLUE_ROYAL, 0.24, 0.34);
    }
    // Eje 4140 + Brida: Azul; collarines: gris acero
    if (/^02 Eje/i.test(sub)) {
      if (/Eje|Brida/i.test(solid + ' ' + prod) && !/Soldadura/i.test(solid)) {
        return make('Eje Cabezal Azul', BLUE_ROYAL, 0.36, 0.34);
      }
      return make('Acero Mecanizado Gris', GRAY_STEEL, 0.6, 0.4);
    }
    // Transmisión Cabezal: Servos SEW en Naranjo B.I.C.H.O.; Corona Z64 y piñones Z20 en Grafito oscuro
    if (/Opaque\(204/i.test(matName) || /Servomotor|Reductor PSF/i.test(prod)) {
      return make('Motor SEW Naranjo BICHO', ORANGE_MAIN, 0.24, 0.34);
    }
    if (/Corona m4|Pinon m4|Rastrillo/i.test(prod + ' ' + solid)) {
      return make('Acero Templado Grafito', BLACK_CHARCOAL, 0.62, 0.36);
    }
    // Nodo sensores: caja gris humo translúcida + Arduino azul + IMU naranjo + cable negro
    if (/translucido/i.test(matName)) {
      return make('Caja Nodo Gris Translúcido', GRAY_GUNMETAL, 0.06, 0.28, 0.4, true);
    }
    if (/PCB azul/i.test(matName)) {
      return make('PCB Arduino Azul', BLUE_BRIGHT, 0.12, 0.36);
    }
    if (/PCB morado/i.test(matName)) {
      return make('PCB IMU Naranjo', ORANGE_MAIN, 0.12, 0.36);
    }
    if (/Rodamiento/i.test(prod)) {
      return make('Rodamiento Acero Claro', GRAY_ALU, 0.72, 0.3);
    }
    if (/Caucho|negro/i.test(matName)) {
      return make('Negro Mate Industrial', BLACK_RUBBER, 0.04, 0.78);
    }
    if (/Esqueleto 20x20/i.test(prod)) {
      return make('Esqueleto Grafito Negro', BLACK_CHARCOAL, 0.55, 0.4);
    }
    if (/^08 Union lata/i.test(sub)) {
      return make('Tornillería Acero Gris', GRAY_ALU, 0.68, 0.36);
    }
    return make('Placas Acero Gris', GRAY_STEEL, 0.54, 0.42);
  }

  // --- 6. Director Final (Azul principal + Naranjo secundario + esqueleto negro + engranajes gris acero) ---
  if (/^Director/i.test(top)) {
    // Servos SEW del Director: Naranjo B.I.C.H.O. con reductor grafito
    if (/C5-A3 Servo SEW/i.test(prod)) {
      if (/Reductor/i.test(solid)) return make('Reductor Grafito', BLACK_CHARCOAL, 0.58, 0.38);
      return make('Motor SEW Naranjo BICHO', ORANGE_MAIN, 0.24, 0.34);
    }
    // Coronas Z76, piñones Z14, bolas y anillos de rodamiento: acero gris brillante
    if (/DIR comprado/i.test(matName) || /^Bola\b/i.test(solid)) {
      return make('Rodamiento Acero Gris', GRAY_ALU, 0.72, 0.3);
    }
    // Esqueleto 20×20×2: negro/grafito estructural
    if (/DIR tiras/i.test(matName)) {
      return make('Esqueleto Grafito Negro', BLACK_CHARCOAL, 0.52, 0.4);
    }
    // Anillos de enlace: naranjo industrial
    if (/DIR enlace/i.test(matName)) {
      return make('Enlace Naranjo BICHO', ORANGE_DEEP, 0.22, 0.38);
    }
    // Tramo B (M1): Azul cobalto vivo
    if (/DIR gira M1/i.test(matName)) {
      return make('Director M1 Azul BICHO', BLUE_ROYAL, 0.24, 0.36);
    }
    // Tramo C (M2): Naranjo B.I.C.H.O. (contraste claro con M1 azul y Cabezal azul marino!)
    if (/DIR gira M2/i.test(matName)) {
      return make('Director M2 Naranjo BICHO', ORANGE_MAIN, 0.24, 0.36);
    }
    // Tramo A (Base fija): Azul marino profundo
    if (/DIR fijo/i.test(matName)) {
      return make('Director Base Azul Marino', BLUE_NAVY, 0.24, 0.36);
    }
    if (/Union lata/i.test(prod)) {
      return make('Tornillería Acero Gris', GRAY_ALU, 0.68, 0.36);
    }
    return make('Acero Mecanizado Gris', GRAY_STEEL, 0.58, 0.42);
  }

  // --- 7. Propulsor (incluye Reductor de fricción delantero, 10 orugas y Caja trasera de motores) ---
  if (/^Prop[uú]lsor/i.test(top)) {
    // Carcasas exteriores RF7 / CT7 / Casing 5 franjas / Tapa trasera CT6: Azul marino principal B.I.C.H.O.
    if (/RF7 Casing|CT7 Casing|^CT6\b/i.test(solid)) {
      return make('Carcasa Azul Marino BICHO', BLUE_NAVY, 0.26, 0.36, 1.0, true);
    }
    if (/^Casing propulsor/i.test(sub)) {
      return make('Carcasa Azul Marino BICHO', BLUE_NAVY, 0.26, 0.36, 1.0, true);
    }
    if (/^Tapa engranajes/i.test(sub)) {
      return make('Tapa Engranajes Grafito', GRAY_GUNMETAL, 0.52, 0.42, 1.0, true);
    }
    // 60 Rodillos UHMW: gris claro satinado (nunca blanco) + ejes negros
    if (/RF4 Rodillo UHMW/i.test(solid)) {
      return make('Rodillo UHMW Gris Claro', GRAY_LIGHT, 0.04, 0.52);
    }
    if (/Reductor de friccion/i.test(sub) && /^RF4 Eje/i.test(solid)) {
      return make('Eje Pavonado Negro', BLACK_CHARCOAL, 0.6, 0.38);
    }
    // 6 Motores SEW L (3 delanteros + 3 traseros): Naranjo B.I.C.H.O. + cajas angulares negro grafito
    if (/Motor SEW/i.test(solid)) {
      return make('Motor SEW Naranjo BICHO', ORANGE_MAIN, 0.24, 0.34);
    }
    if (/Caja angular SEW|Caja angular comprada/i.test(solid)) {
      return make('Caja Angular Grafito', BLACK_CHARCOAL, 0.58, 0.38);
    }
    // 10 Orugas desmontables: Bandas caucho NEGRO + Bastidor AZUL + Pernos gancho NARANJO + Rodillos gris acero
    if (/Banda REFERENCIAL|Banda 136/i.test(solid + ' ' + prod)) {
      return make('Banda Oruga Negro Mate', BLACK_RUBBER, 0.04, 0.8);
    }
    if (/Bastidor oruga/i.test(solid + ' ' + prod)) {
      return make('Bastidor Oruga Azul BICHO', BLUE_ROYAL, 0.38, 0.38);
    }
    if (/Perno gancho|Tornillo M3x6|Tope tensor|Travesano|Soporte central|lengueta/i.test(solid)) {
      return make('Detalle Naranjo BICHO', ORANGE_MAIN, 0.24, 0.38);
    }
    if (/Rodamiento 6000|Rodamiento con brida|Pinon motriz|Rodillo tensor/i.test(solid)) {
      return make('Acero Rodamiento Gris', GRAY_ALU, 0.68, 0.34);
    }
    // Transmisión central: Tubo Ø172 Aluminio gris + Rueda Z100 Bronce-naranjo + Piñones Z15 Azul vivo + Ejes naranjo
    if (/Tubo central alu/i.test(solid)) {
      return make('Tubo Central Aluminio Gris', GRAY_ALU, 0.7, 0.36);
    }
    if (/Rueda central|Adaptador/i.test(solid) || /Lat[oó]n/i.test(matName)) {
      return make('Engranaje Z100 Bronce Naranjo', ORANGE_BRONZE, 0.74, 0.28);
    }
    if (/Pinon motor|Pinon.*bahia|^Pinon\b/i.test(solid) || /azul/i.test(matName)) {
      return make('Piñón Z15 Azul BICHO', BLUE_BRIGHT, 0.36, 0.34);
    }
    if (/Chaveta|Munon pinon/i.test(solid)) {
      return make('Eje Piñón Naranjo', ORANGE_MAIN, 0.35, 0.36);
    }
    if (/Pl[aá]stico.*negro|Casquillo|Reten|Perno M5|Tornillo tensor|Contratuerca|Prisionero/i.test(matName + ' ' + solid)) {
      return make('Fijación Negro Mate', BLACK_RUBBER, 0.08, 0.72);
    }
    if (/Perfil hueco/i.test(prod)) {
      return make('Estructura Propulsor Grafito', GRAY_GUNMETAL, 0.56, 0.42);
    }
    return make('Acero Estructural Gris', GRAY_STEEL, 0.56, 0.42);
  }

  return make('Acero Mecanizado Gris', GRAY_STEEL, 0.55, 0.42);
}
