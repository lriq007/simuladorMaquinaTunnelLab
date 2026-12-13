import * as THREE from 'three';
import type { MaterialFactory } from '../materials';
import { LAYOUT } from '../../sim/machine';
import { anchor, cylZ, gearTeeth, ringZ, shadowed } from './util';

/** Perfil de pala con dientes de sierra (en el plano radial–axial). */
function sawBladeGeometry(len: number, height: number, teeth: number, thickness: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(len, 0);
  const step = len / teeth;
  for (let i = teeth; i > 0; i--) {
    const x0 = i * step;
    s.lineTo(x0, height);
    s.lineTo(x0 - step * 0.45, height - step * 0.55);
    s.lineTo(x0 - step, height - step * 0.55 + 0.002);
  }
  s.lineTo(0, height * 0.7);
  s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0012,
    bevelSegments: 1,
  });
  g.translate(0, 0, -thickness / 2);
  return g;
}

export interface CutterBuild {
  /** Grupo del casing de accionamiento (no gira). */
  drive: THREE.Group;
  /** Eje y corona Z64 dentro del accionamiento (giran con el disco sin atravesar el mamparo al explosionar). */
  driveSpinner: THREE.Group;
  /** Grupo del cabezal (incluye el spinner). */
  head: THREE.Group;
  spinner: THREE.Group;
  jets: THREE.Points;
  updateJets(on: boolean, intensity: number, dt: number): void;
  anchor: THREE.Object3D;
}

export function buildCutter(f: MaterialFactory): CutterBuild {
  const R = LAYOUT.bodyRadius;
  const L = LAYOUT.cutterDriveLength;

  // ---------- Casing de accionamiento (Ø480 × 370) ----------
  const drive = new THREE.Group();
  drive.name = 'cutterDrive';
  const driveSpinner = new THREE.Group();
  driveSpinner.name = 'cutterDriveSpinner';
  drive.add(driveSpinner);
  const paint = f.make('paintNavy', { shell: true });
  const shell = new THREE.Mesh(cylZ(R, R, L, 96, true), paint);
  drive.add(shell);
  // Labios de cromo
  const chrome = f.make('chrome');
  const lipRear = new THREE.Mesh(ringZ(R + 0.004, R - 0.012, 0.012), chrome);
  const lipFront = lipRear.clone();
  lipFront.position.z = L - 0.012;
  drive.add(lipRear, lipFront);
  // Franja naranja (detalle de marca)
  const stripe = new THREE.Mesh(cylZ(R + 0.0015, R + 0.0015, 0.018, 96, true), f.make('paintOrange', { shell: true }));
  stripe.position.z = L * 0.62;
  drive.add(stripe);

  // Interior: corona coaxial y 2 motores con piñón
  const gunmetal = f.make('gunmetal');
  const aluminum = f.make('aluminum');
  const crownZ = L * 0.55;
  const crown = new THREE.Mesh(ringZ(0.13, 0.1, 0.03), gunmetal);
  crown.position.z = crownZ;
  drive.add(crown);
  const crownTeeth = gearTeeth(0.13, 72, [0.007, 0.01, 0.03], f.make('copper'), crownZ + 0.015);
  drive.add(crownTeeth);
  for (const sx of [-1, 1]) {
    const motor = new THREE.Mesh(cylZ(0.045, 0.045, 0.16, 32), aluminum);
    motor.position.set(sx * 0.175, 0, crownZ - 0.15);
    const cap = new THREE.Mesh(cylZ(0.047, 0.047, 0.02, 32), f.make('paintOrange'));
    cap.position.set(sx * 0.175, 0, crownZ - 0.17);
    const pinion = gearTeeth(0.028, 14, [0.006, 0.008, 0.026], f.make('copper'), crownZ + 0.015);
    pinion.position.x = sx * 0.168;
    drive.add(motor, cap, pinion);
  }
  // Eje central y bulkhead trasero
  const shaft = new THREE.Mesh(cylZ(0.035, 0.035, L, 32), f.make('chrome'));
  drive.add(shaft);
  const bulk = new THREE.Mesh(cylZ(R - 0.004, R - 0.004, 0.01, 96), gunmetal);
  drive.add(bulk);

  // ---------- Cabezal (Ø500) ----------
  const head = new THREE.Group();
  head.name = 'cutterhead';
  head.position.z = L;
  const spinner = new THREE.Group();
  head.add(spinner);

  const black = f.make('blackAnodized');
  const orange = f.make('paintOrange');

  // Embudo cónico detrás del disco (acero)
  const funnel = new THREE.Mesh(cylZ(0.17, 0.045, 0.085, 64, true), f.make('aluminum'));
  funnel.material.side = THREE.DoubleSide;
  spinner.add(funnel);

  // Disco anular grueso
  const discZ = 0.075;
  const disc = new THREE.Mesh(ringZ(0.232, 0.17, 0.045), black);
  disc.position.z = discZ;
  spinner.add(disc);
  // Anillo interior y cruz de rayos
  const innerRing = new THREE.Mesh(ringZ(0.17, 0.15, 0.03), black);
  innerRing.position.z = discZ + 0.008;
  spinner.add(innerRing);
  for (let k = 0; k < 4; k++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.034, 0.03), black);
    spoke.rotation.z = (k * Math.PI) / 4;
    spoke.position.z = discZ + 0.025;
    if (k % 2 === 0) spinner.add(spoke);
  }
  const hub = new THREE.Mesh(cylZ(0.045, 0.05, 0.05, 48), f.make('chrome'));
  hub.position.z = discZ;
  spinner.add(hub);
  const nose = new THREE.Mesh(cylZ(0.012, 0.03, 0.025, 32), orange);
  nose.position.z = discZ + 0.05;
  spinner.add(nose);

  // 4 palas grandes en el borde (dientes de sierra), apuntando hacia adelante
  const bladeGeo = sawBladeGeometry(0.085, 0.07, 4, 0.034);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    const pivot = new THREE.Group();
    pivot.rotation.z = a;
    const blade = new THREE.Mesh(bladeGeo, orange);
    // Plano radial (x) – axial (z): rotar el perfil XY para que su Y sea +Z
    blade.rotation.x = Math.PI / 2;
    blade.position.set(0.168, 0, discZ + 0.02);
    pivot.add(blade);
    spinner.add(pivot);
  }

  // 8 piezas de erosión (bloques dentados más pequeños) sobre los rayos
  const smallGeo = sawBladeGeometry(0.05, 0.035, 3, 0.022);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const pivot = new THREE.Group();
    pivot.rotation.z = a;
    const piece = new THREE.Mesh(smallGeo, f.make('paintOrangeLight'));
    piece.rotation.x = Math.PI / 2;
    piece.position.set(k % 2 === 0 ? 0.06 : 0.095, 0, discZ + 0.04);
    pivot.add(piece);
    spinner.add(pivot);
  }

  shadowed(drive);
  shadowed(head);

  // ---------- Chorros de agua (partículas) ----------
  const N = 900;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const jetMat = new THREE.PointsMaterial({
    color: 0xcfe6ff,
    size: 0.006,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const jets = new THREE.Points(geo, jetMat);
  jets.frustumCulled = false;
  jets.visible = false;
  // El agua sale tipo ducha desde la cápsula/cámara fija detrás del disco, no gira con el disco
  head.add(jets);
  const nozzles: [number, number][] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + Math.PI / 8;
    const r = k % 2 === 0 ? 0.08 : 0.13;
    nozzles.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const spawn = (i: number, intensity: number) => {
    const n = nozzles[i % nozzles.length];
    pos[i * 3] = n[0];
    pos[i * 3 + 1] = n[1];
    pos[i * 3 + 2] = 0.035;
    const spread = 0.12;
    vel[i * 3] = n[0] * 0.8 + (Math.random() - 0.5) * spread;
    vel[i * 3 + 1] = n[1] * 0.8 + (Math.random() - 0.5) * spread;
    vel[i * 3 + 2] = 0.9 + intensity * 1.2 + Math.random() * 0.4;
    life[i] = Math.random() * 0.25;
  };
  for (let i = 0; i < N; i++) spawn(i, 0.5);

  const updateJets = (on: boolean, intensity: number, dt: number) => {
    jets.visible = on && intensity > 0.02;
    if (!jets.visible) return;
    const maxLife = 0.12 + intensity * 0.14;
    for (let i = 0; i < N; i++) {
      life[i] += dt;
      if (life[i] > maxLife) spawn(i, intensity);
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
    }
    jetMat.opacity = 0.25 + intensity * 0.35;
    geo.attributes.position.needsUpdate = true;
  };

  const a = anchor('cabezal', 0, 0.3, discZ + 0.05);
  head.add(a);

  return { drive, driveSpinner, head, spinner, jets, updateJets, anchor: a };
}
