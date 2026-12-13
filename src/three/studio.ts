import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BRAND, type TextureSet } from './materials';

/**
 * Mapa de entorno tipo estudio CAD neutro luminoso (RoomEnvironment calibrado):
 * garantiza que aceros satinados, aluminio, latón, cobre, lona terracota y pinturas esmaltadas
 * conserven exactamente el tono y brillo del archivo .step sin teñirse a gris azulado oscuro.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const tex = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  return tex;
}

export interface Showroom {
  group: THREE.Group;
  turntable: THREE.Group;
  display: THREE.Group; // gira con la plataforma; aquí va la máquina
  cradles: THREE.Group; // soportes en V (se ocultan suavemente al explosionar)
  axisY: number;
  reflector?: Reflector;
  lights: THREE.Light[];
  setSize(w: number, h: number): void;
  dispose(): void;
}

export function createShowroom(tex: TextureSet, highQuality: boolean, w: number, h: number): Showroom {
  RectAreaLightUniformsLib.init();
  const group = new THREE.Group();
  group.name = 'showroom';
  const disposables: { dispose(): void }[] = [];

  // Piso espejado
  let reflector: Reflector | undefined;
  if (highQuality) {
    const geo = new THREE.CircleGeometry(14, 64);
    reflector = new Reflector(geo, {
      clipBias: 0.003,
      textureWidth: Math.floor(w * 0.6),
      textureHeight: Math.floor(h * 0.6),
      color: 0x262b36,
    });
    reflector.rotation.x = -Math.PI / 2;
    group.add(reflector);
    disposables.push(geo);
  } else {
    const geo = new THREE.CircleGeometry(14, 64);
    const mat = new THREE.MeshStandardMaterial({ color: 0x121620, metalness: 0.5, roughness: 0.32 });
    const floor = new THREE.Mesh(geo, mat);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    disposables.push(geo, mat);
  }
  // Velo oscuro que difumina el reflejo hacia los bordes
  {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(128, 128, 20, 128, 128, 128);
    grd.addColorStop(0, 'rgba(255,255,255,0.48)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.72)');
    grd.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    const alpha = new THREE.CanvasTexture(c);
    const veilMat = new THREE.MeshBasicMaterial({ color: 0x0c1018, transparent: true, alphaMap: alpha, depthWrite: false });
    const veil = new THREE.Mesh(new THREE.CircleGeometry(14, 64), veilMat);
    veil.rotation.x = -Math.PI / 2;
    veil.position.y = 0.002;
    group.add(veil);
    disposables.push(alpha, veilMat, veil.geometry);
  }

  // Plataforma giratoria
  const turntable = new THREE.Group();
  group.add(turntable);
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x10141e,
    metalness: 0.2,
    roughness: 0.82,
  });
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.84, 0.06, 128), deckMat);
  deck.position.y = 0.03;
  turntable.add(deck);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ee, metalness: 1, roughness: 0.08 });
  const edge = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.008, 8, 160), edgeMat);
  edge.rotation.x = Math.PI / 2;
  edge.position.y = 0.06;
  turntable.add(edge);
  const accentMat = new THREE.MeshBasicMaterial({ color: BRAND.orange });
  const accent = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.612, 160), accentMat);
  accent.rotation.x = -Math.PI / 2;
  accent.position.y = 0.0605;
  turntable.add(accent);
  disposables.push(deckMat, deck.geometry, edgeMat, edge.geometry, accentMat, accent.geometry);

  const display = new THREE.Group();
  display.position.y = 0.06;
  turntable.add(display);

  // Cunas de exhibición (soportes en V) — agrupadas para ocultarse al explosionar
  const axisY = 0.06 + 0.25 + 0.07;
  const cradles = new THREE.Group();
  cradles.name = 'cradles';
  display.add(cradles);
  const cradleMat = new THREE.MeshPhysicalMaterial({ color: 0x1f2430, metalness: 0.85, roughness: 0.28, clearcoat: 0.5 });
  const padMat = new THREE.MeshStandardMaterial({ color: BRAND.orange, roughness: 0.5 });
  for (const z of [-0.55, 0.75]) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.24, 0);
    shape.lineTo(0.24, 0);
    shape.lineTo(0.24, 0.16);
    shape.lineTo(0.17, 0.16);
    shape.lineTo(0, 0.05);
    shape.lineTo(-0.17, 0.16);
    shape.lineTo(-0.24, 0.16);
    shape.lineTo(-0.24, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
    geo.translate(0, 0, -0.04);
    const cr = new THREE.Mesh(geo, cradleMat);
    cr.position.set(0, 0, z);
    cradles.add(cr);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.006, 0.084), padMat);
    pad.position.set(0, 0.052, z);
    cradles.add(pad);
    disposables.push(geo, pad.geometry);
  }
  disposables.push(cradleMat, padMat);

  // Sombra de contacto
  const shadowMat = new THREE.MeshBasicMaterial({ map: tex.floorGlow, transparent: true, depthWrite: false, opacity: 0.8 });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.6), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.062;
  display.add(shadow);
  disposables.push(shadowMat, shadow.geometry);

  // Iluminación de estudio CAD neutra y fiel a los colores del .step (sin dominantes azules ni zonas oscuras)
  const lights: THREE.Light[] = [];
  const hemi = new THREE.HemisphereLight(0xffffff, 0x626b7a, 0.8);
  const key = new THREE.RectAreaLight(0xffffff, 1.8, 4.5, 0.7);
  key.position.set(0, 3.4, 1.4);
  key.lookAt(0, 0.4, 0);
  const side = new THREE.RectAreaLight(0xffffff, 1.5, 0.6, 3.0);
  side.position.set(3.4, 1.4, 1.5);
  side.lookAt(0, 0.45, 0);
  const keyDir = new THREE.DirectionalLight(0xffffff, 1.35);
  keyDir.position.set(5.0, 6.0, 5.0);
  const fillDir = new THREE.DirectionalLight(0xf2f5ff, 0.8);
  fillDir.position.set(-5.0, 3.0, 2.0);
  const rim = new THREE.DirectionalLight(0xffffff, 0.65);
  rim.position.set(-2.0, 4.0, -6.0);
  const underFill = new THREE.DirectionalLight(0xd8e0ee, 0.45);
  underFill.position.set(2.0, -3.0, 2.0);
  lights.push(hemi, key, side, keyDir, fillDir, rim, underFill);
  group.add(...lights);

  return {
    group,
    turntable,
    display,
    cradles,
    axisY,
    reflector,
    lights,
    setSize: (ww, hh) => {
      reflector?.getRenderTarget().setSize(Math.floor(ww * 0.6), Math.floor(hh * 0.6));
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
      reflector?.dispose();
    },
  };
}
