/**
 * B.I.C.H.O. — datos de la máquina (CAD Ensamble 2.step del 8-dic-2026 13:35, commit 4a39751).
 * Fuente canónica: creacionUDDTunnelLab/_bmad-output/specs/spec-bicho-final/SPEC.md,
 * modulos.md, tabla-parametros-v2.md, informe/comun/ficha-cuerpo.tex y docs/Ensamble 2.step.
 *
 * Sistema de coordenadas de la máquina (metros): +Z hacia adelante (frente de excavación),
 * +Y arriba. z = 0 es la cara trasera de la pila de casing plegable (Y_CAD = -1135 mm).
 * Relación con CAD: z = Y_CAD + 1.135 m.
 */

export type ModuleId =
  | 'cabezal'
  | 'direccion'
  | 'reductor'
  | 'propulsion'
  | 'casing'
  | 'muck';

/** Rangos axiales (z) de cada módulo en metros, medidos directamente desde Ensamble 2.step. */
export const LAYOUT = {
  rear: { z0: 0.0, z1: 0.285 },
  reductorTrasero: { z0: 0.273, z1: 0.411 },
  propulsor: { z0: 0.385, z1: 1.885 },
  reductor: { z0: 1.859, z1: 1.997 },
  steeringBase: { z0: 1.985, z1: 2.292 },
  wedge1Length: 0.378, // M1 (z=2.292) → junta oblicua M2 (z=2.670)
  wedge2Length: 0.201, // junta oblicua M2 (z=2.670) → brida cabezal (z=2.871)
  wedgeLength: 0.29, // referencia media para geometría procedural de respaldo
  cutterDriveLength: 0.565, // z=2.871 → 3.436
  cutterheadLength: 0.1, // z=3.436 → 3.536
  /** Radio exterior de corte (Ø500). */
  cutRadius: 0.25,
  /** Radio del cuerpo rígido (Ø500 según Ensamble 2.step). */
  bodyRadius: 0.25,
  /** Radio interior de estructura del propulsor (Ø348). */
  innerRadius: 0.174,
  /** Tubo central de aluminio del propulsor (Ø172). */
  spineRadius: 0.086,
} as const;

/** Ángulo de la junta oblicua del Director en Ensamble 2.step (10°). */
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
      'Disco Ø500×20 con 12 rastras, cola de pez central y 4 paletas agitadoras. Dos servomotores de 2,2 kW con planetarios 70:1 mueven una corona m4 z64 (i = 224) a 6 rpm nominales, con 6 inyectores fijos de lavado a baja presión.',
    hero: { value: 'Ø500', unit: 'MM', caption: '6 rpm · 30 mm/min nominal' },
    specs: [
      { label: 'Rastras de corte', value: '12', note: '8 interiores + 2 calibre + 2 arco interior' },
      { label: 'Transmisión', value: 'i = 224', note: '2× 2,2 kW + planetarios 70:1 + z20/z64' },
      { label: 'Torque op. / pico', value: '3 / 4,5', unit: 'kN·m', note: 'Fusible: anillo cónico 50×80' },
      { label: 'Envolvente', value: 'Ø500 × 699', unit: 'mm', note: 'Lata 0,8 mm · 6 inyectores agua' },
      { label: 'Masa estimada', value: '≈160', unit: 'kg' },
    ],
    complexity: 'Media-alta',
    risk: 'Sobrecorte de rastras de calibre (≈Ø495 vs cuerpo Ø500) y corregir toma de slurry de 1" a 2" en el CAD.',
  },
  {
    id: 'direccion',
    index: '02',
    name: 'Director',
    tagline: 'Mando polar M1/M2 · junta oblicua 10°',
    description:
      'Dos servos SEW CMP sobre rodamientos de 66 bolas (Z76/Z14 m4). M1 orienta el plano y M2 gira la brida oblicua de 10° para cabecear el frente hasta 10° (≤1,7° en operación). El cabezal va apernado y rueda con la dirección, sin hidráulica.',
    hero: { value: '10°', unit: '', caption: 'Operación ≤1,7° · maniobra ≤5°' },
    specs: [
      { label: 'Junta oblicua', value: '10°', note: 'β = acos(cos²10° + sen²10°·cos ψ)' },
      { label: 'Accionamiento', value: '2× SEW CMP', note: 'Corona Z76 / piñón Z14 m4 · encoders' },
      { label: 'Envolvente', value: 'Ø500 × 916', unit: 'mm', note: 'Tiras 20×20×2 · patrón de 5' },
      { label: 'Masa estimada', value: '≈185', unit: 'kg' },
    ],
    complexity: 'Media',
    risk: 'Validar FEA a torsión del esqueleto de tiras 20×20×2 y definir aletas anti-giro tipo tiburón.',
  },
  {
    id: 'reductor',
    index: '03',
    name: 'Reductores de fricción',
    tagline: '2 topes de rodadura + motores propulsor',
    description:
      'Dos reductores iguales delante y detrás del propulsor (Y ±724–862 mm). Cada uno lleva 57 rodillos UHMW en 3 filas para que la bolsa ruede sin deslizar, y aloja un motor del propulsor con freno y caja angular.',
    hero: { value: '2 × 57', unit: 'RODILLOS', caption: 'UHMW Ø24×16 en 3 filas' },
    specs: [
      { label: 'Diámetro / largo', value: 'Ø501,6 × 138', unit: 'mm', note: 'Delantero (empuje) y trasero (retroceso)' },
      { label: 'Filas de rodillos', value: '3', note: 'Radios 192 / 214 / 236 mm' },
      { label: 'Motor integrado', value: '1 c/u', note: 'Motor con freno Ø52×120 + caja angular' },
      { label: 'Masa estimada', value: '≈40', unit: 'kg c/u' },
    ],
    complexity: 'Media',
    risk: 'Desgaste de rodillos UHMW bajo carga (≈15 kN delantero) y verificar holgura del diámetro Ø501,6.',
  },
  {
    id: 'propulsion',
    index: '04',
    name: 'Propulsión',
    tagline: 'Bolsa toroidal · 10 orugas · 2 motores',
    description:
      'Bolsa toroidal de lona poliéster/PVC tipo III (≤25 psi nominal) que presiona contra el túnel. Diez orugas (2×5 de 136 mm) movidas por 2 motores vía tubo central de aluminio Ø172 la hacen rodar contra los dos reductores.',
    hero: { value: '10', unit: 'ORUGAS', caption: '2 secciones × 5 · 2 motores' },
    specs: [
      { label: 'Bolsa toroidal', value: 'Ø525 × 1.500', unit: 'mm', note: 'Lona tipo III · ≤25 psi (≤50 arcilla dura)' },
      { label: 'Orugas', value: '10 × 136', unit: 'mm', note: '87 eslabones paso 14,2 mm · ruedas Ø76' },
      { label: 'Transmisión', value: 'Z15 / Z100', note: 'Tubo central Ø172×3 + caja angular por oruga' },
      { label: 'Masa estimada', value: '≈130', unit: 'kg' },
    ],
    complexity: 'Alta',
    risk: 'Par de las cajas angulares 1:1 (≈3–8 N·m vs 62–99 N·m requeridos por rueda) y validar efecto propulsor en banco.',
  },
  {
    id: 'casing',
    index: '05',
    name: 'Casing plegable',
    tagline: 'Anillos autodesplegables + rampa 5°',
    description:
      'Módulos plegables de 85 mm apilados en la cola (5 en CAD) unidos al reductor trasero por un anillo de enlace. Al avanzar se sueltan y sus 8 aletas abren hasta Ø573 contra el terreno, sin relleno. Lanzamiento desde rampa de 4 m a −5° con winche y 4 eco-blocks.',
    hero: { value: 'Ø573', unit: 'MM', caption: 'Apertura de 8 aletas por módulo' },
    specs: [
      { label: 'Módulo plegable', value: 'Ø500 × 85', unit: 'mm', note: '4+4 aletas · faldón fleje 3 mm' },
      { label: 'Pila en CAD', value: '5 módulos', note: '265 mm + anillo de enlace 60 mm' },
      { label: 'Rampa lanzamiento', value: '4,0 m · 5°', note: 'Huella 10,8×2,03 m · winche + 4 eco-blocks' },
      { label: 'Masa estimada', value: '≈58', unit: 'kg', note: 'Pila de 5 + anillo de enlace' },
    ],
    complexity: 'Media',
    risk: 'Definir cantidad de módulos para 30 m, paso desplegado y demostrar FS ≈ 10 (≈250 kPa) en caja de arena.',
  },
  {
    id: 'muck',
    index: '06',
    name: 'Extracción · Slurry',
    tagline: 'Línea continua de 2" hasta superficie',
    description:
      'El suelo cortado se lava con agua a baja presión de los 6 inyectores del cabezal y sale como slurry por la toma inferior con colador, cruzando el director y el propulsor por una línea de 2" hasta la superficie.',
    hero: { value: '2"', unit: 'SLURRY', caption: '≈6–8 m³ de suelo en 30 m' },
    specs: [
      { label: 'Línea de barro', value: '2"', note: 'Continua en los 30 m de umbilical' },
      { label: 'Línea de agua', value: 'Ø25', unit: 'mm', note: '6 inyectores fijos al ras (baja presión)' },
      { label: 'Volumen total', value: '≈6–8', unit: 'm³', note: 'Sección Ø500 × 30 m' },
    ],
    complexity: 'Media-baja',
    risk: 'Definir caudal de agua, relación agua/suelo y evitar taponamientos en 30 m de manguera de 2".',
  },
];

export const MODULE_BY_ID: Record<ModuleId, ModuleSpec> = Object.fromEntries(
  MODULES.map((m) => [m.id, m])
) as Record<ModuleId, ModuleSpec>;

export const HERO_STATS = [
  { value: 'Ø500', unit: 'MM', caption: 'Diámetro de corte y cuerpo' },
  { value: '3,56', unit: 'M', caption: 'Largo total (Ensamble 2)' },
  { value: '≈600', unit: 'KG', caption: 'Masa estimada (550–650)' },
  { value: '30', unit: 'M', caption: 'Meta NABC 2027 (curva ≥5°)' },
];
