import * as THREE from 'three';

/** Colores de marca (manual B.I.C.H.O.). */
export const BRAND = {
  navy: 0x010d63,
  navyBright: 0x04137a,
  orange: 0xef8b01,
  orangeLight: 0xffa21f,
  steel: 0xb3b6bf,
  lightGray: 0xdadada,
  fog: 0xe8e9f1,
};

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export interface TextureSet {
  brushed: THREE.Texture; // rugosidad de aluminio cepillado
  bag: THREE.Texture; // patrón de la bolsa (permite ver la rodadura)
  bagAlpha: THREE.Texture;
  degree: THREE.Texture; // collar graduado
  soil: THREE.Texture;
  strata: THREE.Texture;
  hatch: THREE.Texture; // casing con compuertas
  floorGlow: THREE.Texture; // sombra de contacto
  dispose(): void;
}

export function createTextures(maxAniso: number): TextureSet {
  const brushed = canvasTex(
    512,
    64,
    (g) => {
      g.fillStyle = '#7a7a7a';
      g.fillRect(0, 0, 512, 64);
      for (let i = 0; i < 1400; i++) {
        const y = Math.random() * 64;
        const v = 90 + Math.random() * 90;
        g.strokeStyle = `rgba(${v},${v},${v},0.35)`;
        g.lineWidth = Math.random() * 0.8 + 0.2;
        g.beginPath();
        g.moveTo(Math.random() * 512, y);
        g.lineTo(Math.random() * 512, y + (Math.random() - 0.5) * 0.6);
        g.stroke();
      }
    },
    false
  );
  brushed.anisotropy = maxAniso;

  const bag = canvasTex(256, 256, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
    // costuras longitudinales y bandas transversales (se ve la rodadura)
    g.fillStyle = 'rgba(0,0,0,0.10)';
    for (let i = 0; i < 8; i++) g.fillRect(0, i * 32, 256, 2);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, 0, 6, 256);
    g.fillRect(128, 0, 3, 256);
  });
  bag.anisotropy = maxAniso;

  const bagAlpha = canvasTex(
    64,
    64,
    (g) => {
      g.fillStyle = '#d0d0d0';
      g.fillRect(0, 0, 64, 64);
    },
    false
  );

  const degree = canvasTex(2048, 64, (g) => {
    g.fillStyle = '#0b0f1e';
    g.fillRect(0, 0, 2048, 64);
    for (let d = 0; d < 360; d += 5) {
      const x = (d / 360) * 2048;
      const major = d % 30 === 0;
      g.fillStyle = major ? '#ffffff' : '#7d8296';
      g.fillRect(x, 0, major ? 3 : 1.5, major ? 26 : 14);
      if (major) {
        g.font = '600 20px Blinker, sans-serif';
        g.fillStyle = '#e8e9f1';
        g.fillText(String(d), x + 6, 52);
      }
    }
    g.fillStyle = '#ef8b01';
    g.fillRect(0, 0, 6, 64);
  });
  degree.anisotropy = maxAniso;

  const soil = canvasTex(512, 512, (g) => {
    g.fillStyle = '#4a3527';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = Math.random();
      g.fillStyle = v > 0.5 ? `rgba(120,90,62,${Math.random() * 0.35})` : `rgba(30,20,14,${Math.random() * 0.35})`;
      const s = Math.random() * 4 + 1;
      g.fillRect(Math.random() * 512, Math.random() * 512, s, s);
    }
  });
  soil.anisotropy = maxAniso;

  const strata = canvasTex(1024, 512, (g) => {
    const layers = ['#5b4635', '#6b5240', '#7a5e45', '#5a4433', '#4c3a2c', '#3f3025', '#352a22'];
    let y = 0;
    let i = 0;
    while (y < 512) {
      const h = 40 + Math.random() * 70;
      g.fillStyle = layers[i % layers.length];
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 6);
      g.lineTo(1024, 512);
      g.lineTo(0, 512);
      g.fill();
      y += h;
      i++;
    }
    for (let k = 0; k < 6000; k++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.2})`;
      g.fillRect(Math.random() * 1024, Math.random() * 512, 2, 2);
    }
  });

  const hatch = canvasTex(1024, 256, (g) => {
    g.fillStyle = '#8f939e';
    g.fillRect(0, 0, 1024, 256);
    g.strokeStyle = 'rgba(20,24,40,0.55)';
    g.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const x = 40 + i * 256;
      g.strokeRect(x, 50, 170, 150);
      g.fillStyle = 'rgba(20,24,40,0.55)';
      g.fillRect(x + 150, 115, 12, 22);
    }
  });
  hatch.anisotropy = maxAniso;

  const floorGlow = canvasTex(256, 256, (g) => {
    const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
    grd.addColorStop(0, 'rgba(0,0,0,0.85)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.45)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
  });

  const all = [brushed, bag, bagAlpha, degree, soil, strata, hatch, floorGlow];
  return {
    brushed,
    bag,
    bagAlpha,
    degree,
    soil,
    strata,
    hatch,
    floorGlow,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}

export type MatKind =
  | 'paintNavy'
  | 'paintOrange'
  | 'paintOrangeLight'
  | 'gunmetal'
  | 'aluminum'
  | 'chrome'
  | 'rubber'
  | 'blackAnodized'
  | 'bag'
  | 'steelCan'
  | 'degree'
  | 'copper'
  | 'glass';

/**
 * Crea materiales por módulo para poder atenuarlos ("fantasma") sin afectar a otros.
 * Los materiales "shell" aceptan el plano de corte.
 */
export class MaterialFactory {
  private created: THREE.Material[] = [];

  constructor(
    private tex: TextureSet,
    private cutPlanes: THREE.Plane[]
  ) {}

  make(kind: MatKind, opts: { shell?: boolean } = {}): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
    let m: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
    switch (kind) {
      case 'paintNavy':
        m = new THREE.MeshPhysicalMaterial({
          color: BRAND.navyBright,
          metalness: 0.55,
          roughness: 0.32,
          clearcoat: 1,
          clearcoatRoughness: 0.04,
        });
        break;
      case 'paintOrange':
        m = new THREE.MeshPhysicalMaterial({
          color: BRAND.orange,
          metalness: 0.35,
          roughness: 0.3,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
        });
        break;
      case 'paintOrangeLight':
        m = new THREE.MeshPhysicalMaterial({
          color: BRAND.orangeLight,
          metalness: 0.3,
          roughness: 0.32,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
        });
        break;
      case 'gunmetal':
        m = new THREE.MeshPhysicalMaterial({
          color: 0x2b2f3a,
          metalness: 0.9,
          roughness: 0.3,
          clearcoat: 0.4,
          clearcoatRoughness: 0.2,
        });
        break;
      case 'aluminum':
        m = new THREE.MeshPhysicalMaterial({
          color: 0xc9ccd4,
          metalness: 1,
          roughness: 0.32,
          roughnessMap: this.tex.brushed,
          anisotropy: 0.8,
        });
        break;
      case 'chrome':
        m = new THREE.MeshStandardMaterial({ color: 0xf2f3f7, metalness: 1, roughness: 0.06 });
        break;
      case 'rubber':
        m = new THREE.MeshPhysicalMaterial({
          color: 0x15161a,
          metalness: 0,
          roughness: 0.62,
          sheen: 0.4,
          sheenColor: new THREE.Color(0x30333d),
        });
        break;
      case 'blackAnodized':
        m = new THREE.MeshPhysicalMaterial({
          color: 0x101114,
          metalness: 0.6,
          roughness: 0.42,
          clearcoat: 0.6,
          clearcoatRoughness: 0.25,
        });
        break;
      case 'copper':
        m = new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 1, roughness: 0.28 });
        break;
      case 'bag':
        m = new THREE.MeshPhysicalMaterial({
          color: BRAND.orangeLight,
          map: this.tex.bag,
          metalness: 0,
          roughness: 0.28,
          clearcoat: 0.8,
          clearcoatRoughness: 0.1,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        break;
      case 'steelCan':
        m = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: this.tex.hatch,
          metalness: 0.85,
          roughness: 0.36,
          clearcoat: 0.3,
        });
        break;
      case 'degree':
        m = new THREE.MeshStandardMaterial({ map: this.tex.degree, metalness: 0.5, roughness: 0.4 });
        break;
      case 'glass':
        m = new THREE.MeshPhysicalMaterial({
          color: 0xe8e9f1,
          metalness: 0,
          roughness: 0.05,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        break;
    }
    if (opts.shell) {
      m.clippingPlanes = this.cutPlanes;
      m.clipShadows = true;
      m.side = THREE.DoubleSide;
    }
    m.userData.baseOpacity = m.opacity;
    m.userData.baseTransparent = m.transparent;
    this.created.push(m);
    return m;
  }

  getCutPlanes(): THREE.Plane[] {
    return this.cutPlanes;
  }

  getTextures(): TextureSet {
    return this.tex;
  }

  dispose() {
    this.created.forEach((m) => m.dispose());
  }
}

/** Aplica en conjunto la atenuación de módulo ("fantasma") y el desvanecimiento del casing. */
function applyMaterialVisibility(m: THREE.Material) {
  const base = (m.userData.baseOpacity as number) ?? 1;
  const baseT = (m.userData.baseTransparent as boolean) ?? false;
  const ghost = (m.userData.ghostAmount as number) ?? 0;
  const fade = (m.userData.casingAlpha as number) ?? 1;
  const target = base * (1 - ghost * 0.86) * fade;
  const wantT = baseT || ghost > 0.01 || fade < 0.995;
  if (m.transparent !== wantT) {
    m.transparent = wantT;
    m.needsUpdate = true;
  }
  m.opacity = target;
  if (!baseT) {
    m.depthWrite = ghost < 0.5 && fade > 0.85;
  }
}

/** Atenúa (o restaura) todos los materiales de un grupo (selección de módulo). */
export function setGhost(group: THREE.Object3D, amount: number) {
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      m.userData.ghostAmount = amount;
      applyMaterialVisibility(m);
    }
  });
}

/** Desvanece progresivamente una carcasa exterior / bolsa (alpha 1 = opaca, 0 = oculta). */
export function setCasingFade(group: THREE.Object3D, alpha: number, transparentRenderOrder = 4) {
  const clamped = Math.max(0, Math.min(1, alpha));
  group.visible = clamped > 0.008;
  if (!group.visible) return;
  const fading = clamped < 0.995;
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const isBaseT = mats.some((m) => Boolean(m.userData.baseTransparent));
    mesh.castShadow = !isBaseT && clamped > 0.82;
    mesh.renderOrder = fading || isBaseT ? transparentRenderOrder : 0;
    for (const m of mats) {
      m.userData.casingAlpha = clamped;
      applyMaterialVisibility(m);
    }
  });
}
