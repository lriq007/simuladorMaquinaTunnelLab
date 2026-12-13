import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { BRAND, type TextureSet } from './materials';

/**
 * Mapa de entorno tipo estudio automotriz/CAD con contraste controlado:
 * caja gris-pizarra media y tiras softbox alargadas a lo largo del eje de la máquina
 * para esculpir reflejos metálicos nítidos en pintura azul marino con clearcoat,
 * aluminio satinado, naranjo metálico, cromo y bolsa ámbar sin quemar a blanco.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(24, 14, 24),
    new THREE.MeshBasicMaterial({ color: 0x3f4757, side: THREE.BackSide })
  );
  room.position.y = 4.5;
  s.add(room);

  const bounceFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({ color: 0x313846, side: THREE.DoubleSide })
  );
  bounceFloor.rotation.x = -Math.PI / 2;
  bounceFloor.position.y = -2.4;
  s.add(bounceFloor);

  const panel = (w: number, h: number, intensity: number, pos: THREE.Vector3, look: THREE.Vector3, tint = 0xffffff) => {
    const m = new THREE.MeshBasicMaterial({ color: tint, side: THREE.DoubleSide });
    m.color.multiplyScalar(intensity);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.copy(pos);
    p.lookAt(look);
    s.add(p);
  };
  const c = new THREE.Vector3(0, 0.45, 0);
  // Tira cenital principal alargada (reflejo especular continuo sobre el lomo del cilindro)
  panel(2.4, 11.5, 2.05, new THREE.Vector3(0.4, 7.6, 0), c, 0xfffaf2);
  // Softbox lateral principal cálido-neutro (esculpe flanco 3/4 y cabezal)
  panel(6.5, 4.2, 1.78, new THREE.Vector3(9.5, 3.6, 4.4), c, 0xfff9f0);
  // Tira trasera fría (recorte metálico de contorno para orugas negras y disco anodizado)
  panel(6.0, 4.6, 1.6, new THREE.Vector3(-9.2, 3.8, -3.5), c, 0xdceaff);
  // Softbox frontal (ilumina disco negro anodizado, rastras naranjas y cavidad del cabezal)
  panel(6.8, 3.2, 1.42, new THREE.Vector3(2.4, 1.8, 9.8), c, 0xf8faff);
  // Relleno trasero derecho e izquierdo para el casing obturador y rodamientos
  panel(6.5, 3.4, 1.32, new THREE.Vector3(7.5, 2.3, -6.8), c, 0xeef4ff);
  panel(6.5, 3.2, 1.22, new THREE.Vector3(-7.5, 2.2, 6.2), c, 0xf8f6f0);
  panel(8.0, 2.6, 1.15, new THREE.Vector3(0, 3.2, -10.0), c, 0xe6effc);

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
  cradles: THREE.Group; // soportes en V (se ocultan suavemente al explosionar)
  axisY: number;
  reflector?: Reflector;
  lights: THREE.Light[];
  setSize(w: number, h: number): void;
  dispose(): void;
}

export function createShowroom(tex: TextureSet, highQuality: boolean, w: number, h: number): Showroom {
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
    veil.renderOrder = -2;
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
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x8e95a3, metalness: 0.7, roughness: 0.34 });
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
  const cradleMat = new THREE.MeshPhysicalMaterial({ color: 0x2d3444, metalness: 0.78, roughness: 0.34, clearcoat: 0.35 });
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
  shadow.renderOrder = -1;
  display.add(shadow);
  disposables.push(shadowMat, shadow.geometry);

  // Iluminación de estudio escultórica de 4 puntos + contra-luz fría (separa piezas oscuras sin quemar reflejos)
  const lights: THREE.Light[] = [];
  const hemi = new THREE.HemisphereLight(0xf2f6ff, 0x3b4252, 0.72);
  const keyDir = new THREE.DirectionalLight(0xfffaf2, 1.38);
  keyDir.position.set(4.8, 5.6, 5.4);
  const fillDir = new THREE.DirectionalLight(0xe6f0ff, 0.9);
  fillDir.position.set(-5.0, 3.2, 5.2);
  const rim = new THREE.DirectionalLight(0xd6e6ff, 1.15);
  rim.position.set(-3.2, 4.6, -5.8);
  const underFill = new THREE.DirectionalLight(0xffeed8, 0.48);
  underFill.position.set(2.2, -2.0, 3.0);
  lights.push(hemi, keyDir, fillDir, rim, underFill);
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
