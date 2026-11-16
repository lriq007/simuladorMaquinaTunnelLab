/**
 * B.I.C.H.O. — datos de la máquina.
 * Fuente: Contexto_Proyecto_BICHO.md (16 nov 2026). Las cifras con "≈" son estimaciones
 * y las marcadas "por confirmar" no están validadas.
 *
 * Sistema de coordenadas de la máquina (metros): +Z hacia adelante (frente de excavación),
 * +Y arriba. z = 0 es la cara trasera del módulo de casing y soporte.
 */

export type ModuleId =
  | 'cabezal'
  | 'direccion'
  | 'reductor'
  | 'propulsion'
  | 'casing'
  | 'muck';

/** Rangos axiales (z) de cada módulo en metros. */
export const LAYOUT = {
  rear: { z0: 0.0, z1: 0.25 },
  propulsor: { z0: 0.25, z1: 1.75 },
  reductor: { z0: 1.75, z1: 1.83 },
  steeringBase: { z0: 1.83, z1: 1.95 },
  wedgeLength: 0.18,
  cutterDriveLength: 0.37,
  cutterheadLength: 0.1,
  /** Radio exterior de corte (Ø500). */
  cutRadius: 0.25,
  /** Radio de los módulos rígidos (Ø480). */
  bodyRadius: 0.24,
  /** Radio del casing interior (Ø350). */
  innerRadius: 0.175,
  /** Espina central ≈Ø168. */
  spineRadius: 0.084,
} as const;

export const WEDGE_ALPHA_DEG = 5; // 2 × 5° = 10° de giro máximo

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
    tagline: 'Hidroescudo rotativo',
    description:
      'El cabezal gira y lanza chorros de agua a presión que erosionan el suelo. Dos motores laterales mueven una corona coaxial al eje.',
    hero: { value: 'Ø500', unit: 'MM', caption: 'Diámetro de corte' },
    specs: [
      { label: 'Piezas de erosión', value: '8' },
      { label: 'Motores', value: '2', note: 'Piñón sobre corona Ø240–300' },
      { label: 'Casing de accionamiento', value: 'Ø480 × 370', unit: 'mm' },
      { label: 'Masa estimada', value: '≈60–80', unit: 'kg' },
    ],
    complexity: 'Media-alta',
    risk: 'Sellar la junta rotativa de agua y validar el rendimiento del chorro en arcilla.',
  },
  {
    id: 'direccion',
    index: '02',
    name: 'Dirección',
    tagline: 'Dos anillos en cuña · Risley',
    description:
      'Una base fija y dos anillos con cuña giran cada uno por su lado. Según cómo se combinen, el frente apunta hasta 10° en cualquier dirección. Sin hidráulica.',
    hero: { value: '10°', unit: '', caption: 'En cualquier dirección' },
    specs: [
      { label: 'Cuña por anillo', value: '5°', note: '5° + 5° = 10° máx.' },
      { label: 'Accionamiento', value: 'Eléctrico', note: 'Sin bomba ni aceite a presión' },
      { label: 'Envolvente', value: 'Ø480 × ≈490', unit: 'mm' },
      { label: 'Masa estimada', value: '≈30–50', unit: 'kg' },
    ],
    complexity: 'Media',
    risk: 'Precisión de anillos y rodamientos; control que traduzca el giro de los anillos en el ángulo del cabezal.',
  },
  {
    id: 'reductor',
    index: '03',
    name: 'Reductor de fricción',
    tagline: 'Tope de rodadura',
    description:
      'Disco con rodillos delante del propulsor. Hace de tope para que la bolsa toroidal ruede en vez de deslizar.',
    hero: { value: '≈60', unit: 'RODILLOS', caption: 'En el perímetro' },
    specs: [
      { label: 'Diámetro', value: 'Ø500', unit: 'mm' },
      { label: 'Masa estimada', value: '≈10–15', unit: 'kg' },
    ],
    complexity: 'Media',
    risk: 'Desgaste de rodillos contra la bolsa.',
  },
  {
    id: 'propulsion',
    index: '04',
    name: 'Propulsión',
    tagline: 'Bolsa toroidal y orugas',
    description:
      'Una bolsa toroidal inflada presiona contra el túnel. Diez orugas internas la hacen rodar, como una oruga de tanque inflable. El empuje nace en la propia máquina.',
    hero: { value: '10', unit: 'ORUGAS', caption: 'Movidas por 5 motores' },
    specs: [
      { label: 'Bolsa', value: 'Ø500 / Ø350 × 1.500', unit: 'mm' },
      { label: 'Eslabones', value: '≈870', note: 'Paso 14,2 mm' },
      { label: 'Casing', value: 'Acero 0,8', unit: 'mm', note: 'Compuertas magnéticas' },
      { label: 'Masa estimada', value: '≈100–140', unit: 'kg' },
    ],
    complexity: 'Alta',
    risk: 'Espacio por motor (≈75 × 48 × 45 mm), arrugas de la bolsa y cumplimiento neumático.',
  },
  {
    id: 'casing',
    index: '05',
    name: 'Casing y soporte',
    tagline: 'Estructura trasera',
    description:
      'Sostiene el túnel detrás de la máquina y aloja las líneas de servicio. El casing se despliega a medida que avanza.',
    hero: { value: 'Ø350', unit: 'MM', caption: 'Lata de acero 0,8 mm' },
    specs: [
      { label: 'Unión', value: 'Soldadura de tapón' },
      { label: 'Masa estimada', value: '≈30–60', unit: 'kg' },
    ],
    complexity: 'Media',
    risk: 'Factor de seguridad alto (≈10) o ensayos que lo respalden; la lata delgada es débil a la torsión.',
  },
  {
    id: 'muck',
    index: '06',
    name: 'Extracción de material',
    tagline: 'Palas y poleas',
    description:
      'Palas montadas en una cadena que corre sobre poleas recogen el material erosionado en el frente y lo trasladan hacia atrás, hasta el portal.',
    hero: { value: '≈6–8', unit: 'M³', caption: 'De suelo en 30 m' },
    specs: [
      { label: 'Mecanismo', value: 'Palas sobre poleas' },
      { label: 'Masa estimada', value: 'Por confirmar' },
    ],
    complexity: 'Media-baja',
    risk: 'Caudal de material frente al avance; atascos si el frente produce más de lo que se retira.',
  },
];

export const MODULE_BY_ID: Record<ModuleId, ModuleSpec> = Object.fromEntries(
  MODULES.map((m) => [m.id, m])
) as Record<ModuleId, ModuleSpec>;

export const HERO_STATS = [
  { value: 'Ø500', unit: 'MM', caption: 'Diámetro de corte' },
  { value: '≈300', unit: 'KG', caption: 'Peso estimado' },
  { value: '10°', unit: '', caption: 'De giro sin hidráulica' },
  { value: '30', unit: 'M', caption: 'Meta de excavación' },
];
