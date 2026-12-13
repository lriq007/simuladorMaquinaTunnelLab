/**
 * B.I.C.H.O. — datos de la máquina (CAD Ensamble 2 Copy.step del 11-dic-2026).
 *
 * Sistema de coordenadas de la máquina (metros): +Z hacia adelante (frente de excavación),
 * +Y arriba (cáncamos de izaje). z = 0 es la cara trasera de la pila de casing plegable
 * (Y_CAD = -1135 mm). Relación con CAD: z = Y_CAD + 1.135 m.
 */

export type ModuleId = 'cabezal' | 'direccion' | 'propulsion' | 'casing' | 'muck';

/** Rangos axiales (z) de cada módulo en metros, medidos directamente desde Ensamble 2 Copy.step. */
export const LAYOUT = {
  rear: { z0: 0.0, z1: 0.265 },
  rearMotors: { z0: 0.273, z1: 0.385 },
  propulsor: { z0: 0.385, z1: 1.885 },
  steeringBase: { z0: 1.885, z1: 2.293 }, // incluye anillo de rodadura delantero (z=1.885..1.997) + base M1 (z=1.997..2.293)
  wedge1Length: 0.377, // M1 (z=2.293) → junta oblicua M2 (z=2.670)
  wedge2Length: 0.201, // junta oblicua M2 (z=2.670) → brida cabezal (z=2.871)
  wedgeLength: 0.29, // referencia media para geometría procedural de respaldo
  cutterDriveLength: 0.565, // z=2.871 → 3.436
  cutterheadLength: 0.1, // z=3.436 → 3.536
  /** Radio exterior de corte (Ø500). */
  cutRadius: 0.25,
  /** Radio del cuerpo rígido (Ø500 según Ensamble 2 Copy.step). */
  bodyRadius: 0.25,
  /** Radio interior de estructura del propulsor (Ø350). */
  innerRadius: 0.175,
  /** Tubo central de aluminio del propulsor (Ø172). */
  spineRadius: 0.086,
} as const;

/** Ángulo de la junta oblicua del Director en Ensamble 2 Copy.step (10°). */
export const OBLIQUE_JOINT_DEG = 10;
/** Límite máximo de inclinación del frente (operación ≤1,7° · maniobra ≤5° · máximo 10°). */
export const MAX_STEER_TILT_DEG = 10;
/** Equivalente en semi-ángulo de cuña para el diagrama polar (2 × 5° = 10° máx.). */
export const WEDGE_ALPHA_DEG = 5;

export interface SpecRow {
  label: string;
  value: string;
  unit?: string;
  note?: string;
}

export interface ModuleSpec {
  id: ModuleId;
  index: string;
  name: string;
  tagline: string;
  description: string;
  hero: { value: string; unit: string; caption: string };
  specs: SpecRow[];
  complexity: 'Alta' | 'Media-alta' | 'Media' | 'Media-baja';
  risk: string;
}

export const MODULES: ModuleSpec[] = [
  {
    id: 'cabezal',
    index: '01',
    name: 'Cabezal',
    tagline: 'Corte mecánico A2 · bidireccional',
    description:
      'Disco Ø500×20 azul con 12 rastras naranjas, cola de pez central y 4 paletas con dientes planos. Dos servomotores SEW CMP71M naranjos con planetarios PSF322 mueven la corona m4 z64 grafito a 6 rpm nominales, con manifold azul de 6 inyectores de agua, rastrillo fijo y nodo de sensores (Arduino azul + IMU BNO086).',
    hero: { value: 'Ø500', unit: 'MM', caption: '6 rpm · 30 mm/min nominal' },
    specs: [
      { label: 'Rastras de corte', value: '12', note: '8 interiores + 2 calibre + 2 arco interior' },
      { label: 'Transmisión', value: 'i = 224', note: '2× SEW CMP71M + PSF322 + z20/z64' },
      { label: 'Electrónica', value: 'Arduino + IMU', note: 'Caja translúcida con BNO086 y sensor Hall' },
      { label: 'Envolvente', value: 'Ø500 × 699', unit: 'mm', note: 'Lata 0,8 mm · 6 inyectores agua' },
      { label: 'Masa estimada', value: '≈160', unit: 'kg' },
    ],
    complexity: 'Media-alta',
    risk: 'Sobrecorte de rastras de calibre (≈Ø495 vs cuerpo Ø500) y sellado del eje ante suelo abrasivo.',
  },
  {
    id: 'direccion',
    index: '02',
    name: 'Director',
    tagline: 'Mando polar M1/M2 · junta oblicua 10° · apoyo de rodadura',
    description:
      'Conjunto articulado de 3 tramos en paleta B.I.C.H.O. (base azul marino, tramo M1 azul, brida oblicua M2 naranja y esqueleto negro grafito) con dos servos SEW CMP naranjos sobre rodamientos de 66 bolas (Z76/Z14 m4) y junta oblicua de 10°. Su base trasera integra el anillo de rodadura con 60 rodillos UHMW grises y 3 motores SEW L.',
    hero: { value: '10°', unit: '', caption: 'Operación ≤1,7° · maniobra ≤5°' },
    specs: [
      { label: 'Junta oblicua', value: '10°', note: 'β = acos(cos²10° + sen²10°·cos ψ)' },
      { label: 'Accionamiento', value: '2× SEW CMP', note: 'Corona Z76 / piñón Z14 m4 · 2×66 bolas' },
      { label: 'Apoyo trasero', value: '60 rodillos', note: 'UHMW en 3 filas × 20 + 3 motores SEW L' },
      { label: 'Envolvente', value: 'Ø500 × 986', unit: 'mm', note: 'Esqueleto grafito 20×20×2 · patrón de 5' },
      { label: 'Masa estimada', value: '≈215', unit: 'kg' },
    ],
    complexity: 'Media',
    risk: 'Validar FEA a torsión del esqueleto de tiras 20×20×2 y desgaste de los rodillos UHMW bajo carga frontal.',
  },
  {
    id: 'propulsion',
    index: '03',
    name: 'Propulsión',
    tagline: 'Bolsa toroidal PVC · 10 orugas · transmisión Z100/Z15',
    description:
      'Bolsa toroidal de lona PVC azul marino 0,4 mm (≤25 psi nominal) que presiona contra el túnel. Diez casetes de oruga desmontables de caucho negro y bastidor azul (2×5 en patrón de 72°, con detalles naranjos y cajas angulares grafito) se accionan desde el tubo central de aluminio gris Ø172 mediante la rueda Z100, 5 piñones azules Z15 y la caja trasera con 3 motores SEW L naranjos.',
    hero: { value: '10', unit: 'ORUGAS', caption: '2 secciones × 5 · transmisión central' },
    specs: [
      { label: 'Bolsa toroidal', value: 'Ø500 × 1.500', unit: 'mm', note: 'Lona PVC azul 0,4 mm · válvula inflado · ≤25 psi' },
      { label: 'Orugas desmontables', value: '10 × 136', unit: 'mm', note: 'Banda negra + bastidor azul + detalles naranjos' },
      { label: 'Transmisión central', value: 'Z15 / Z100', note: 'Tubo Ø172 gris + rueda Z100 bronce + 5 Z15 azules' },
      { label: 'Caja trasera', value: '3× SEW L', note: 'Motores naranjos + placa CT6 gris + 4 escuadras CT10' },
      { label: 'Masa estimada', value: '≈165', unit: 'kg' },
    ],
    complexity: 'Alta',
    risk: 'Par de las cajas angulares 1:1 en los casetes desmontables y validar efecto propulsor en banco.',
  },
  {
    id: 'casing',
    index: '04',
    name: 'Casing plegable',
    tagline: '5 módulos apilados + pasadores de latón',
    description:
      'Cinco módulos plegables de 85 mm apilados en la cola (Módulo 1 a Módulo 5) unidos por 4 juegos de pasadores Ø6×30 y vinculados a la propulsión con 4 escuadras CT10. Cada módulo combina aros galvanizados grises Ø500, 8 aletas desplegables y lona PVC naranja.',
    hero: { value: '5', unit: 'MÓDULOS', caption: 'Aros grises Ø500 + 8 aletas + lona PVC naranja' },
    specs: [
      { label: 'Módulo plegable', value: 'Ø500 × 85', unit: 'mm', note: '4+4 aletas acero gris + lona PVC naranja' },
      { label: 'Pila en CAD', value: '5 módulos', note: '265 mm apilados · 4 juegos de pasadores U1–U4' },
      { label: 'Rampa lanzamiento', value: '4,0 m · 5°', note: 'Huella 10,8×2,03 m · winche + 4 eco-blocks' },
      { label: 'Masa estimada', value: '≈58', unit: 'kg', note: 'Pila de 5 módulos + pasadores' },
    ],
    complexity: 'Media',
    risk: 'Definir cantidad de módulos para 30 m, paso desplegado y demostrar FS ≈ 10 (≈250 kPa) en caja de arena.',
  },
  {
    id: 'muck',
    index: '05',
    name: 'Extracción · Slurry',
    tagline: 'Línea slurry 2" + línea de agua Ø25',
    description:
      'El suelo cortado se lava con agua a baja presión desde la línea Ø25 (6 inyectores en el cabezal) y se extrae como slurry por la tubería inferior de 2" con colador, cruzando por el interior del tubo central Ø172 hasta la salida trasera.',
    hero: { value: '2"', unit: 'SLURRY', caption: '≈6–8 m³ de suelo en 30 m' },
    specs: [
      { label: 'Línea de barro', value: '2" (slurry)', note: 'Continua desde cabezal hasta fin del casing' },
      { label: 'Línea de agua', value: 'Ø25', unit: 'mm', note: 'Manifold compacto + 6 inyectores al ras' },
      { label: 'Volumen total', value: '≈6–8', unit: 'm³', note: 'Sección Ø500 × 30 m' },
    ],
    complexity: 'Media-baja',
    risk: 'Definir caudal de agua, relación agua/suelo y evitar taponamientos en 30 m de manguera de 2".',
  },
];

export const MODULE_BY_ID: Record<ModuleId, ModuleSpec> = Object.fromEntries(
  MODULES.map((m) => [m.id, m])
) as Record<ModuleId, ModuleSpec>;

export interface CalloutSpec {
  id:
    | 'rotor'
    | 'cabezal-drive'
    | 'director-joint'
    | 'director-base'
    | 'orugas'
    | 'propulsor-spine'
    | 'propulsor-rear'
    | 'casing-mods'
    | 'pipes';
  label: string;
  detail: string;
  color: string;
  moduleId: ModuleId;
  band: 'top' | 'bottom';
}

/** Etiquetas descriptivas de piezas internas que se muestran al expandir la vista explosionada. */
export const EXPLODED_CALLOUTS: CalloutSpec[] = [
  { id: 'rotor', label: 'Cabezal · Disco Ø500 y 12 rastras', detail: 'Disco azul, 12 rastras naranjas y cola de pez', color: '#ef8b01', moduleId: 'cabezal', band: 'bottom' },
  { id: 'cabezal-drive', label: 'Cabezal · 2× SEW · Corona Z64 · IMU', detail: 'Servos SEW naranjos, corona grafito y nodo sensores', color: '#1f66d9', moduleId: 'cabezal', band: 'top' },
  { id: 'director-joint', label: 'Director · Junta oblicua 10°', detail: 'M1 azul · M2 naranja · Z76 · 2×66 bolas', color: '#ef8b01', moduleId: 'direccion', band: 'top' },
  { id: 'director-base', label: 'Director · Base y 60 rodillos UHMW', detail: 'Base azul marino + 60 rodillos grises + 3× SEW L', color: '#173db3', moduleId: 'direccion', band: 'bottom' },
  { id: 'orugas', label: 'Propulsión · 10 Casetes de orugas', detail: 'Banda negra + bastidor azul + detalles naranjos', color: '#173db3', moduleId: 'propulsion', band: 'bottom' },
  { id: 'propulsor-spine', label: 'Propulsión · Tubo Ø172 y Z100/Z15', detail: 'Tubo gris + rueda Z100 bronce + 5 piñones azules', color: '#e08f24', moduleId: 'propulsion', band: 'bottom' },
  { id: 'propulsor-rear', label: 'Propulsión · Caja 3× SEW traseros', detail: '3 motores SEW L naranjos + tapa CT6 gris', color: '#ef8b01', moduleId: 'propulsion', band: 'bottom' },
  { id: 'casing-mods', label: 'Casing plegable · 5 Módulos', detail: 'Aros grises · lona naranja · pasadores bronce', color: '#d97008', moduleId: 'casing', band: 'top' },
  { id: 'pipes', label: 'Tuberías · Agua Ø25 y Slurry 2"', detail: 'Agua azul Ø25 y extracción slurry 2" grafito', color: '#1f66d9', moduleId: 'muck', band: 'top' },
];

export const HERO_STATS = [
  { value: 'Ø500', unit: 'MM', caption: 'Diámetro de corte y cuerpo' },
  { value: '3,54', unit: 'M', caption: 'Largo total (Ensamble 2)' },
  { value: '≈600', unit: 'KG', caption: 'Masa estimada (550–650)' },
  { value: '30', unit: 'M', caption: 'Meta NABC 2027 (curva ≥5°)' },
];
