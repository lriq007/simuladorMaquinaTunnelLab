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
  steeringBase: { z0: 1.885, z1: 2.266 }, // anillo de rodadura delantero (z=1.885..1.997) + base fija M1 (z=1.997..2.266)
  wedge1Length: 0.405, // plano M1 (z=2.266) → centro exacto de la junta oblicua 10° M2 (z=2.671)
  wedge2Length: 0.200, // junta oblicua M2 (z=2.671) → brida plana delantera al cabezal (z=2.871)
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
    tagline: 'Erosionador rotatorio · ducha en cámara · triturado',
    description:
      'Disco Ø500 negro anodizado con 12 rastras naranjas y cola de pez central, montado sobre un eje con corona grande Z64 movida por 2 motores con piñón (escalable a un 3.er motor). El agua a presión se inyecta tipo ducha desde la cápsula de barro (6 inyectores conectados desde superficie) y el suelo arcilloso/greda entra por abajo contra cruces/rastrillo fijos que trituran los grumos en pasta bombeable.',
    hero: { value: 'Ø500', unit: 'MM', caption: 'Suelo arcilloso/greda · túnel ≈4 m prof.' },
    specs: [
      { label: 'Accionamiento', value: '2× Motores', note: 'Corona central Z64 + piñones Z20 (opción 3.er motor)' },
      { label: 'Inyección agua', value: '6 boquillas', note: 'Tipo ducha desde cámara de barro · manguera a superficie' },
      { label: 'Triturado barro', value: 'Cámara baja', note: 'Rastrillo y cruces rompen grumos antes de succión' },
      { label: 'Conexión exterior', value: 'Alámbrica', note: '30 m agua + 30 m slurry + 30 m cables eléctricos' },
      { label: 'Masa estimada', value: '≈160', unit: 'kg', note: 'Sin rocas hasta ~10 m según estudio geológico' },
    ],
    complexity: 'Media-alta',
    risk: 'Sobrecorte de rastras de calibre y sellado del eje central frente a barro arcilloso abrasivo.',
  },
  {
    id: 'direccion',
    index: '02',
    name: 'Director',
    tagline: 'Inspirado en F-35 · 2 cuñas (10°) · núcleo libre Ø18 cm',
    description:
      'Direccionador inspirado en la tobera vectorial del avión F-35, acotado a 10° en cualquier dirección (la competencia exige ≥5°). Emplea 2 cuñas giratorias —Cuña 1 naranjo metálico y Cuña 2 aluminio cepillado— movidas por motor y engranaje (pueden girar separadas o combinadas). Su paso central libre de ≈18 cm permite que cables y tuberías se reacomoden sin torcerse ni cortarse.',
    hero: { value: '10°', unit: '', caption: '2 cuñas · meta competencia ≥5°' },
    specs: [
      { label: 'Cuñas activas', value: '2 cuñas', note: 'Cuña 1 (naranjo) + Cuña 2 (aluminio) · independientes o combinadas' },
      { label: 'Paso interno', value: '≈18 cm', note: 'Centro libre para cables y tuberías sin torsión' },
      { label: 'Transmisión', value: '2× SEW CMP', note: 'Coronas Z76 / piñones Z14 · rodamientos de 66 bolas' },
      { label: 'Reductor fricción', value: '60 rodillos', note: 'Sándwich de pletinas acero + UHMW en apoyo trasero' },
      { label: 'Masa estimada', value: '≈215', unit: 'kg', note: 'Avance lento y controlado; rigidez ligada al largo' },
    ],
    complexity: 'Media',
    risk: 'A mayor largo rígido más distancia cuesta curvar y enderezar; validar desgaste de rodillos UHMW.',
  },
  {
    id: 'propulsion',
    index: '03',
    name: 'Propulsión',
    tagline: 'Bolsa toroidal ámbar · 10 orugas en estrella · >600 kg',
    description:
      'La bolsa toroidal translúcida se infla contra el túnel; al ser empujada en sentido contrario por las orugas choca contra el reductor de fricción (sándwich de pletinas con rodillos) generando el avance. Para soportar los >600 kg de peso se dispusieron 10 orugas en forma de estrella (2 sets × 5 en pares, con doble apoyo inferior y menos carga en el techo) sobre un núcleo rígido de 1,5 m con discos de acero de 3 mm y perfiles huecos.',
    hero: { value: '10', unit: 'ORUGAS', caption: 'Estrella 2×5 en pares · doble apoyo inferior' },
    specs: [
      { label: 'Bolsa toroidal', value: 'Ø500 × 1,5 m', note: 'Membrana inflable + reductor de fricción en sándwich' },
      { label: 'Disposición', value: 'Estrella 2×5', note: 'Doble oruga inferior por gravedad · menor carga superior' },
      { label: 'Motores en pares', value: '3 + 3 SEW L', note: 'Transmisión por tubo Ø172, rueda Z100 y 5 piñones Z15' },
      { label: 'Estructura rígida', value: 'Discos 3 mm', note: 'Acero 3 mm + perfiles huecos contra presión de tierra' },
      { label: 'Transporte', value: 'Ganchos M12', note: 'Cáncamos solo para izaje/transporte (no van al tunelar)' },
    ],
    complexity: 'Alta',
    risk: 'Sincronización de pares en las 10 orugas y validar tracción bolsa–reductor de fricción en banco.',
  },
  {
    id: 'casing',
    index: '04',
    name: 'Casing plegable',
    tagline: 'Tipo obturador de cámara · geotela + aros · ≈6× extensible',
    description:
      'En vez de hormigón o piezas rígidas pesadas, el casing funciona como el obturador de una cámara o fuelle extensible: geotela reforzada y aros estructurales que plegados ocupan muy poco espacio y se extienden hasta ≈6 veces su largo. Se instala primero la bolsa desinflada y se van apernando módulos sucesivos (con escuadras en "L" y pernos) conforme avanza la máquina para evitar roce excesivo.',
    hero: { value: '≈6×', unit: 'EXT.', caption: 'Geotela reforzada + aros · unión con piezas en "L"' },
    specs: [
      { label: 'Principio', value: 'Obturador', note: 'Fuelle extensible en geotela reforzada + aros acero' },
      { label: 'Relación despliegue', value: '≈6× largo', note: 'Plegado compacto; se extiende al acompañar el avance' },
      { label: 'Armado modular', value: 'Piezas en "L"', note: 'Módulos apernados (5–6 m) que se agregan al avanzar' },
      { label: 'Pila en CAD', value: '5 módulos', note: '265 mm apilados · pasadores de latón + 4 escuadras CT10' },
    ],
    complexity: 'Media',
    risk: 'Mantener el casing por fuera tirando hacia adentro sin roce excesivo y validar resistencia radial.',
  },
  {
    id: 'muck',
    index: '05',
    name: 'Extracción · Slurry',
    tagline: 'Bomba de diafragma sin hélice · umbilical 30 m',
    description:
      'Extracción hidráulica mediante bomba tipo slurry / de diafragma sin hélice (pistones/chupones accionados por aire con motor aislado en cámara seca). Al no tener hélice, tolera aire y pequeñas piedras sin romperse ni sobrecalentarse. Toda la máquina opera de forma alámbrica con 30 m de agua Ø25, 30 m de barro 2" y 30 m de cables pasando por el tubo central Ø172.',
    hero: { value: '2"', unit: 'SLURRY', caption: 'Bomba de diafragma sin hélice · motor seco' },
    specs: [
      { label: 'Bomba slurry', value: 'Diafragma', note: 'Sin hélice (por aire) · tolera aire y piedrecillas' },
      { label: 'Aislación motor', value: 'Cámara aire', note: 'Motor aislado sin contacto con agua ni barro' },
      { label: 'Umbilical 30 m', value: 'Alámbrico', note: '30 m agua Ø25 + 30 m barro 2" + 30 m cables' },
    ],
    complexity: 'Media-baja',
    risk: 'Calibrar caudal de agua en suelo arcilloso/greda para evitar taponamientos en 30 m de manguera.',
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
  { id: 'rotor', label: 'Cabezal · Disco Ø500 y 12 rastras', detail: 'Disco negro anodizado, 12 rastras naranjas y cola de pez', color: '#ef8b01', moduleId: 'cabezal', band: 'bottom' },
  { id: 'cabezal-drive', label: 'Cabezal · 2× Motores · Z64 · Ducha agua', detail: 'Corona cobre Z64, 6 inyectores de agua y triturador', color: '#ef8b01', moduleId: 'cabezal', band: 'top' },
  { id: 'director-joint', label: 'Director · 2 Cuñas tipo F-35 (10°)', detail: 'Cuña 1 naranjo · Cuña 2 aluminio · núcleo libre Ø18 cm', color: '#ef8b01', moduleId: 'direccion', band: 'top' },
  { id: 'director-base', label: 'Reductor fricción · 60 rodillos UHMW', detail: 'Sándwich de acero + 60 rodillos + 3 motores delanteros', color: '#b3b6bf', moduleId: 'direccion', band: 'bottom' },
  { id: 'orugas', label: 'Propulsión · 10 Orugas en estrella', detail: '2×5 en pares con doble apoyo inferior (>600 kg)', color: '#b3b6bf', moduleId: 'propulsion', band: 'bottom' },
  { id: 'propulsor-spine', label: 'Propulsión · Tubo Ø172 y Z100/Z15', detail: 'Discos acero 3 mm, perfiles huecos y rueda Z100 bronce', color: '#ef8b01', moduleId: 'propulsion', band: 'bottom' },
  { id: 'propulsor-rear', label: 'Propulsión · 3× Motores SEW traseros', detail: 'Motores en pares + tapa CT6 + 4 escuadras en "L"', color: '#ef8b01', moduleId: 'propulsion', band: 'bottom' },
  { id: 'casing-mods', label: 'Casing · Obturador plegable (≈6×)', detail: '5 módulos geotela + aros acero + pasadores latón', color: '#ef8b01', moduleId: 'casing', band: 'top' },
  { id: 'pipes', label: 'Umbilical · Agua Ø25 y Slurry 2"', detail: 'Bomba diafragma sin hélice · 30 m alámbrico', color: '#b3b6bf', moduleId: 'muck', band: 'top' },
];

export const HERO_STATS = [
  { value: 'Ø500', unit: 'MM', caption: 'Diámetro de corte y cuerpo' },
  { value: '3,54', unit: 'M', caption: 'Largo total (Ensamble 2)' },
  { value: '≈600', unit: 'KG', caption: 'Masa estimada (550–650)' },
  { value: '30', unit: 'M', caption: 'Meta NABC 2027 (curva ≥5°)' },
];
