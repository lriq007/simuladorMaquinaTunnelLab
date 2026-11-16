import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { BRAND, type TextureSet } from './materials';

/** Mapa de entorno tipo estudio fotográfico: sala oscura con softboxes. */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(24, 12, 24),
    new THREE.MeshBasicMaterial({ color: 0x07080c, side: THREE.BackSide })
  );
  room.position.y = 4;
  s.add(room);
  const panel = (w: number, h: number, intensity: number, pos: THREE.Vector3, look: THREE.Vector3, tint = 0xffffff) => {
    const m = new THREE.MeshBasicMaterial({ color: tint, side: THREE.DoubleSide });
    m.color.multiplyScalar(intensity);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.copy(pos);
    p.lookAt(look);
    s.add(p);
  };
  const c = new THREE.Vector3(0, 0.5, 0);
  // Softbox cenital alargada (líneas de reflejo largas en la pintura)
  panel(9, 1.4, 6, new THREE.Vector3(0, 7, 0), c);
  panel(9, 0.35, 9, new THREE.Vector3(0, 6.5, 2.5), c);
  panel(9, 0.35, 9, new THREE.Vector3(0, 6.5, -2.5), c);
  // Tiras laterales verticales
  panel(0.6, 5, 4, new THREE.Vector3(9, 2.5, 3), c);
  panel(0.6, 5, 4, new THREE.Vector3(-9, 2.5, -3), c);
  // Contraluz frío y acento cálido bajo (eco del naranjo de marca)
  panel(6, 2, 2.2, new THREE.Vector3(0, 3, -10), c, 0xdfe8ff);
  panel(5, 0.5, 1.2, new THREE.Vector3(4, 0.4, 9), c, 0xffb45c);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(s, 0.035).texture;
  pmrem.dispose();
  s.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  return tex;
}

export interface Showroom {
  group: THREE.Group;
  turntable: THREE.Group;
  display: THREE.Group; // gira con la plataforma; aquí va la máquina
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
      color: 0x23252c,
    });
    reflector.rotation.x = -Math.PI / 2;
    group.add(reflector);
    disposables.push(geo);
  } else {
    const geo = new THREE.CircleGeometry(14, 64);
    const mat = new THREE.MeshStandardMaterial({ color: 0x0c0d12, metalness: 0.6, roughness: 0.25 });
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
    grd.addColorStop(0, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    grd.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    const alpha = new THREE.CanvasTexture(c);
    const veilMat = new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, alphaMap: alpha, depthWrite: false });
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
    color: 0x08090c,
    metalness: 0.2,
    roughness: 0.85,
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

  // Cunas de exhibición (soportes en V)
  const axisY = 0.06 + 0.25 + 0.07;
  const cradleMat = new THREE.MeshPhysicalMaterial({ color: 0x1a1d26, metalness: 0.9, roughness: 0.25, clearcoat: 0.6 });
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
    display.add(cr);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.006, 0.084), padMat);
    pad.position.set(0, 0.052, z);
    display.add(pad);
    disposables.push(geo, pad.geometry);
  }
  disposables.push(cradleMat, padMat);

  // Sombra de contacto
  const shadowMat = new THREE.MeshBasicMaterial({ map: tex.floorGlow, transparent: true, depthWrite: false, opacity: 0.9 });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.6), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.062;
  display.add(shadow);
  disposables.push(shadowMat, shadow.geometry);

  // Luces directas
  const lights: THREE.Light[] = [];
  const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x0a0a0f, 0.25);
  const key = new THREE.RectAreaLight(0xffffff, 3, 4.2, 0.5);
  key.position.set(0, 3.3, 1.2);
  key.lookAt(0, 0.35, 0);
  const side = new THREE.RectAreaLight(0xe8eeff, 2.5, 0.4, 2.5);
  side.position.set(3.2, 1.2, 1.5);
  side.lookAt(0, 0.4, 0);
  const rim = new THREE.DirectionalLight(0xbfd2ff, 1.2);
  rim.position.set(-4, 2.5, -5);
  const warm = new THREE.DirectionalLight(0xffc27a, 0.5);
  warm.position.set(4, 0.6, 5);
  lights.push(hemi, key, side, rim, warm);
  group.add(...lights);

  return {
    group,
    turntable,
    display,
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
