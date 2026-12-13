import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CalloutSpec, ModuleId } from '../sim/machine';
import { EXPLODED_CALLOUTS, MODULES } from '../sim/machine';
import { MACHINE_LENGTH, type Simulation } from '../sim/physics';
import type { DriveCamera, Mode, UiState } from '../state/store';
import { BichoModel } from './BichoModel';
import { BRAND, createTextures, type TextureSet } from './materials';
import { createShowroom, createStudioEnvironment, type Showroom } from './studio';
import { DriveWorld } from './world';
import { tryLoadRealGeometry } from './assetSwap';

export interface HotspotPoint {
  id: ModuleId;
  x: number;
  y: number;
  visible: boolean;
}

export interface CalloutPoint {
  id: CalloutSpec['id'];
  /** Posición de la etiqueta (siempre dentro del área segura sin superponer paneles). */
  x: number;
  y: number;
  /** Posición exacta en pantalla del punto 3D de la pieza (para línea guía). */
  ax: number;
  ay: number;
  visible: boolean;
  opacity: number;
}

export interface HoverPartInfo {
  label: string;
  moduleId: ModuleId;
  x: number;
  y: number;
}

export type IntroPhase = 'loading' | 'assembling' | 'ready';

const STEADY_EXPOSURE = 1.18;
const INTRO_HOLD_S = 0.55;
const INTRO_IMPLODE_S = 3.4;
const INTRO_TOTAL_S = 4.6;
const INTRO_UI_REVEAL_S = 2.75;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Encuadres por módulo (en el marco de la plataforma; la máquina mira a +Z). */
const FOCUS: Record<ModuleId, { offset: [number, number, number]; dz: number }> = {
  cabezal: { offset: [1.05, 0.4, 1.15], dz: 0 },
  direccion: { offset: [1.25, 0.48, 0.55], dz: -0.05 },
  propulsion: { offset: [2.1, 0.85, 0.45], dz: -0.1 },
  casing: { offset: [1.05, 0.5, -1.05], dz: 0 },
  muck: { offset: [0.85, 0.15, -1.05], dz: 0.1 },
};

export class BichoScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private tex: TextureSet;
  private env: THREE.Texture;
  private showroom: Showroom;
  private world: DriveWorld;
  private driveLights = new THREE.Group();
  model: BichoModel;
  private guides = new THREE.Group();
  private guideArrow!: THREE.Group;
  private guideRef!: THREE.Line;
  private guidePath!: THREE.Line;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerScreen = { x: 0, y: 0 };
  private pointerInside = false;
  private lastHoverCheck = 0;

  private frame = 0;
  private disposed = false;
  private last = performance.now();
  private high: boolean;

  private ui: UiState;
  private mode: Mode | null = null;
  private explode = 0;
  private cutaway = 0;
  private camGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private introT = -1;
  private realLoaded = false;
  private introPhase: IntroPhase = 'loading';
  private turntableSpeed = 0.12;
  private driveCamPos = new THREE.Vector3();
  private driveCamTarget = new THREE.Vector3();
  private driveCamInit = false;
  private userOrbiting = false;

  onHotspots?: (pts: HotspotPoint[]) => void;
  onCallouts?: (pts: CalloutPoint[]) => void;
  onHoverPart?: (info: HoverPartInfo | null) => void;
  onRealGeometry?: (loaded: boolean) => void;
  onIntroPhase?: (phase: IntroPhase) => void;

  constructor(
    private container: HTMLElement,
    private sim: Simulation,
    ui: UiState,
    private callbacks: { onContextLost?: () => void } = {}
  ) {
    this.ui = ui;
    this.high = ui.quality === 'alta';

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.high ? Math.min(window.devicePixelRatio, 2) : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0;
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onLost);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave);

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.02, 200);
    this.camera.position.set(5.5, 0.6, 7.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 0.7;
    this.controls.maxDistance = 13;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.target.set(0, 0.38, 0);
    this.controls.addEventListener('start', () => {
      this.camGoal = null;
      this.userOrbiting = true;
      this.onHoverPart?.(null);
    });
    this.controls.addEventListener('end', () => {
      this.userOrbiting = false;
    });

    this.tex = createTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.env = createStudioEnvironment(this.renderer);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 1.02;

    this.showroom = createShowroom(this.tex, this.high, w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
    this.scene.add(this.showroom.group);

    this.world = new DriveWorld(this.tex);
    this.scene.add(this.world.group);
    const hemi = new THREE.HemisphereLight(0xe6eeff, 0x3a2e22, 0.85);
    const dir = new THREE.DirectionalLight(0xfffaf2, 1.75);
    dir.position.set(-4, 8, -3);
    const driveRim = new THREE.DirectionalLight(0xdce8ff, 0.85);
    driveRim.position.set(4, 4, 6);
    this.driveLights.add(hemi, dir, dir.target, driveRim);
    this.scene.add(this.driveLights);

    this.model = new BichoModel(this.tex);
    // Ocultar el placeholder procedural mientras carga bicho-v4.glb para que siempre entre directo con el modelo nuevo
    this.model.root.visible = false;
    this.showroom.cradles.visible = false;
    this.buildGuides();

    this.onResize();
    this.setMode(ui.mode, true);
    this.renderer.toneMappingExposure = ui.introDone ? STEADY_EXPOSURE : 0.65;

    window.addEventListener('resize', this.onResize);
    this.frame = requestAnimationFrame(this.loop);

    tryLoadRealGeometry(this.model).then((ok) => {
      if (this.disposed) return;
      this.realLoaded = true;
      this.model.root.visible = true;
      if (!this.ui.introDone && this.mode !== 'drive') {
        // Arrancar en vista 100% explosionada y animar hacia implosionada (ensamblada)
        this.explode = 1.0;
        this.introT = 0;
        this.renderer.toneMappingExposure = 0;
        this.camera.position.set(5.35, 1.55, 5.55);
        this.controls.target.set(0, this.showroom.axisY + 0.14, 0);
        this.controls.update();
        this.model.root.position.y = this.showroom.axisY - 0.06 + 0.15;
        this.model.root.position.z = -BichoModel.CENTER_Z - 0.18;
        this.model.update(this.sim, {
          explode: 1.0,
          cutaway: 0,
          ghost: {},
          jetsOn: false,
          jetIntensity: 0,
          muckLoad: 0,
          dt: 1.0,
        });
        this.setIntroPhase('assembling');
      } else {
        this.introT = -1;
        this.explode = this.mode === 'drive' ? 0 : this.ui.explode;
        this.renderer.toneMappingExposure = STEADY_EXPOSURE;
        this.setIntroPhase('ready');
      }
      this.onRealGeometry?.(ok);
    });
  }

  private setIntroPhase(phase: IntroPhase) {
    if (this.introPhase === phase) return;
    this.introPhase = phase;
    this.onIntroPhase?.(phase);
  }

  private onPointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerScreen.x = e.clientX - rect.left;
    this.pointerScreen.y = e.clientY - rect.top;
    this.pointerNdc.x = (this.pointerScreen.x / Math.max(rect.width, 1)) * 2 - 1;
    this.pointerNdc.y = -(this.pointerScreen.y / Math.max(rect.height, 1)) * 2 + 1;
    this.pointerInside = true;
  };

  private onPointerLeave = () => {
    this.pointerInside = false;
    this.onHoverPart?.(null);
  };

  // ------------------------------------------------------------------ guías
  private buildGuides() {
    const mat = new THREE.MeshBasicMaterial({ color: BRAND.orange, toneMapped: false });
    this.guideArrow = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.62, 12), mat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.31;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.075, 4), mat);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.65;
    this.guideArrow.add(shaft, head);
    this.guides.add(this.guideArrow);

    const refGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 0.8)]);
    this.guideRef = new THREE.Line(
      refGeo,
      new THREE.LineDashedMaterial({ color: 0xb3b6bf, dashSize: 0.03, gapSize: 0.02, transparent: true, opacity: 0.8 })
    );
    this.guideRef.computeLineDistances();
    this.guides.add(this.guideRef);

    const pathGeo = new THREE.BufferGeometry().setFromPoints(new Array(40).fill(0).map(() => new THREE.Vector3()));
    this.guidePath = new THREE.Line(
      pathGeo,
      new THREE.LineBasicMaterial({ color: BRAND.orangeLight, transparent: true, opacity: 0.7 })
    );
    this.guides.add(this.guidePath);
    this.scene.add(this.guides);
  }

  private updateGuides() {
    const show = this.mode === 'steering' && this.ui.showGuides;
    this.guides.visible = show;
    if (!show) return;
    const head = this.model.cutter.head;
    head.updateWorldMatrix(true, false);
    const nose = _v.set(0, 0, 0.13).applyMatrix4(head.matrixWorld);
    const dir = _v2.set(0, 0, 1).transformDirection(head.matrixWorld);
    this.guideArrow.position.copy(nose);
    _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.guideArrow.quaternion.copy(_q);
    const axis = new THREE.Vector3(0, 0, 1).transformDirection(this.model.root.matrixWorld);
    this.guideRef.position.copy(nose);
    this.guideRef.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);

    const snap = this.sim.snapshot;
    const pos = this.guidePath.geometry.attributes.position as THREE.BufferAttribute;
    const R = snap.curveRadius;
    const p = nose.clone();
    const d = axis.clone();
    const turnAxis = new THREE.Vector3().crossVectors(axis, dir);
    if (turnAxis.lengthSq() > 1e-8) turnAxis.normalize();
    const n = pos.count;
    const step = 6 / (n - 1);
    for (let i = 0; i < n; i++) {
      pos.setXYZ(i, p.x, p.y, p.z);
      if (R) d.applyAxisAngle(turnAxis, step / R);
      p.addScaledVector(d, step);
    }
    pos.needsUpdate = true;
    this.guidePath.geometry.computeBoundingSphere();
  }

  // ------------------------------------------------------------------ modos
  setUi(ui: UiState) {
    const prev = this.ui;
    this.ui = ui;
    if (ui.mode !== this.mode) this.setMode(ui.mode);
    if (ui.selected !== prev.selected && this.mode === 'showroom') this.focus(ui.selected);
    // Ajustar suavemente la distancia de cámara al expandir/contraer para mantener toda la máquina encuadrada
    if (
      ui.explode !== prev.explode &&
      this.mode === 'showroom' &&
      !ui.selected &&
      !this.userOrbiting &&
      this.introT < 0
    ) {
      const prevF = 1 + 0.34 * prev.explode;
      const nextF = 1 + 0.34 * ui.explode;
      const ratio = nextF / prevF;
      const basePos = this.camGoal ? this.camGoal.pos : this.camera.position;
      const baseTgt = this.camGoal ? this.camGoal.target : this.controls.target;
      const offset = basePos.clone().sub(baseTgt);
      const nextDist = THREE.MathUtils.clamp(offset.length() * ratio, 2.2, 9.5);
      offset.setLength(nextDist);
      const nextTgt = new THREE.Vector3(baseTgt.x, this.showroom.axisY - 0.02 + 0.14 * ui.explode, baseTgt.z);
      this.camGoal = { pos: nextTgt.clone().add(offset), target: nextTgt };
    }
    if (ui.explode !== prev.explode && this.mode === 'steering' && !this.userOrbiting && this.introT < 0) {
      this.focus('direccion', true);
    }
    if (ui.driveCamera !== prev.driveCamera) this.driveCamInit = false;
    if (ui.introDone && !prev.introDone) {
      this.introT = -1;
      this.explode = this.mode === 'drive' ? 0 : ui.explode;
      this.renderer.toneMappingExposure = STEADY_EXPOSURE;
      this.setIntroPhase('ready');
      if (this.mode === 'showroom') this.focus(ui.selected);
    }
  }

  private setMode(mode: Mode, initial = false) {
    this.mode = mode;
    const root = this.model.root;
    root.removeFromParent();
    if (mode === 'drive') {
      this.world.group.add(root);
      this.showroom.group.visible = false;
      this.world.group.visible = true;
      this.driveLights.visible = true;
      this.scene.background = new THREE.Color(0x090a0d);
      this.scene.fog = new THREE.FogExp2(0x090a0d, 0.03);
      this.scene.environmentIntensity = 0.9;
      this.controls.enabled = false;
      this.driveCamInit = false;
      this.camGoal = null;
      this.sim.fastRings = false;
      this.onHoverPart?.(null);
    } else {
      this.showroom.display.add(root);
      root.position.set(0, this.showroom.axisY - 0.06, -BichoModel.CENTER_Z);
      root.quaternion.identity();
      this.showroom.group.visible = true;
      this.world.group.visible = false;
      this.driveLights.visible = false;
      this.scene.background = new THREE.Color(0x0c1018);
      this.scene.fog = null;
      this.scene.environmentIntensity = 1.02;
      this.controls.enabled = true;
      this.sim.fastRings = mode === 'steering';
      if (!initial) {
        if (mode === 'steering') this.focus('direccion', true);
        else this.focus(this.ui.selected);
      }
    }
  }

  /** Vuela la cámara a un módulo (o a la vista general). */
  focus(id: ModuleId | null, steering = false) {
    const display = this.showroom.display;
    if (id) this.showroom.turntable.userData.speed = 0;
    display.updateWorldMatrix(true, false);
    if (!id) {
      const expScale = 1 + 0.34 * this.ui.explode;
      this.camGoal = {
        pos: new THREE.Vector3(3.45, 1.15, 3.85).multiplyScalar(this.portraitFactor() * expScale),
        target: new THREE.Vector3(0, this.showroom.axisY - 0.02 + 0.14 * this.ui.explode, -0.05),
      };
      return;
    }
    const anchorObj = this.model.anchors[id];
    anchorObj.updateWorldMatrix(true, false);
    const a = anchorObj.getWorldPosition(new THREE.Vector3());
    const local = display.worldToLocal(a.clone());
    const exp = this.ui.explode;
    local.y = this.showroom.axisY - 0.06 + (steering ? 0.15 * exp : 0);
    local.z += FOCUS[id].dz;
    const f: [number, number, number] = steering ? [3.55, 0.62, 1.1] : FOCUS[id].offset;
    if (steering) local.z += 0.58 + 0.42 * exp;
    const scale = this.portraitFactor() * (steering ? 1 + 0.34 * exp : 1);
    const camLocal = local.clone().add(new THREE.Vector3(f[0], f[1], f[2]).multiplyScalar(scale));
    this.camGoal = {
      pos: display.localToWorld(camLocal),
      target: display.localToWorld(local.clone()),
    };
  }

  private portraitFactor() {
    const a = this.camera.aspect;
    return a >= 1 ? 1 : Math.min(2.2, 1 + (1 - a) * 1.6);
  }

  private driveCameraGoal(kind: DriveCamera, outPos: THREE.Vector3, outTarget: THREE.Vector3) {
    const root = this.model.root;
    root.updateWorldMatrix(true, false);
    const L = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z).applyMatrix4(root.matrixWorld);
    switch (kind) {
      case 'persecucion':
        L(-1.1, 0.75, -1.9, outPos);
        L(0, 0, 1.6, outTarget);
        break;
      case 'frente':
        L(-0.55, 0.28, MACHINE_LENGTH + 1.0, outPos);
        L(0, 0, MACHINE_LENGTH - 0.3, outTarget);
        break;
      case 'seccion': {
        L(0, 0, 1.4, outTarget);
        outPos.copy(outTarget).add(_v.set(-6.2, 0.9, 0.6));
        break;
      }
      case 'superficie': {
        L(0, 0, 1.4, outTarget);
        outPos.copy(outTarget).add(_v.set(-3.2, 7.5, -6.5));
        break;
      }
    }
  }

  // ------------------------------------------------------------------ bucle
  private loop = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.max(0, Math.min((now - this.last) / 1000, 0.1));
    this.last = now;
    const ui = this.ui;

    if (this.mode === 'drive') {
      this.sim.step(dt, { advance: true });
    } else {
      this.sim.step(dt, { advance: false, demoSpin: ui.demoAnimations || ui.autoDemo });
    }

    if (!this.realLoaded) {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.introT >= 0) {
      this.introT += dt;
      const expT = THREE.MathUtils.clamp(this.introT / INTRO_HOLD_S, 0, 1);
      const expE = 1 - Math.pow(1 - expT, 3);
      this.renderer.toneMappingExposure = expE * STEADY_EXPOSURE;

      // Mantener 100% explosionada brevemente e implosionar suavemente a 0% (ensamblada)
      const impU = THREE.MathUtils.clamp((this.introT - INTRO_HOLD_S) / INTRO_IMPLODE_S, 0, 1);
      const impEase = impU < 0.5 ? 4 * impU * impU * impU : 1 - Math.pow(-2 * impU + 2, 3) / 2;
      this.explode = 1 - impEase;

      const camU = THREE.MathUtils.clamp(this.introT / 4.25, 0, 1);
      const camE = 1 - Math.pow(1 - camU, 3);
      const aspectPad = this.camera.aspect < 1.75 ? Math.min(1.22, 1.75 / Math.max(this.camera.aspect, 0.8)) : 1;
      const fromPos = new THREE.Vector3(5.35, 1.55, 5.55).multiplyScalar(this.portraitFactor());
      const toPos = new THREE.Vector3(4.35, 1.02, 4.95).multiplyScalar(this.portraitFactor() * aspectPad);
      const fromTgt = new THREE.Vector3(0, this.showroom.axisY + 0.14, 0);
      const toTgt = new THREE.Vector3(-0.72, this.showroom.axisY - 0.02, 0.52);
      this.camera.position.lerpVectors(fromPos, toPos, camE);
      this.controls.target.lerpVectors(fromTgt, toTgt, camE);

      if (this.introT >= INTRO_UI_REVEAL_S) this.setIntroPhase('ready');
      if (this.introT >= INTRO_TOTAL_S) {
        this.introT = -1;
        this.explode = 0;
        this.renderer.toneMappingExposure = STEADY_EXPOSURE;
        this.setIntroPhase('ready');
      }
    } else {
      this.explode = THREE.MathUtils.damp(this.explode, this.mode === 'drive' ? 0 : ui.explode, 6, dt);
    }

    if (this.mode !== 'drive') {
      this.model.root.position.y = this.showroom.axisY - 0.06 + 0.15 * this.explode;
      this.model.root.position.z = -BichoModel.CENTER_Z - 0.18 * this.explode;
      // Ocultar suavemente las cunas negras al expandir o en modo Dirección para que no estorben la vista
      const ct = this.mode === 'steering' ? 1 : THREE.MathUtils.clamp(this.explode / 0.2, 0, 1);
      const cs = ct * ct * (3 - 2 * ct);
      this.showroom.cradles.position.y = -0.22 * cs;
      this.showroom.cradles.visible = ct < 0.98;
    }
    this.cutaway = THREE.MathUtils.damp(this.cutaway, ui.cutaway ? 1 : 0, 5, dt);

    const ghost: Partial<Record<ModuleId, number>> = {};
    if (this.mode === 'steering') {
      for (const m of MODULES) ghost[m.id] = m.id === 'direccion' ? 0 : m.id === 'cabezal' ? 0.55 : 0.8;
    } else if (this.mode === 'showroom' && ui.selected) {
      for (const m of MODULES) ghost[m.id] = m.id === ui.selected ? 0 : 0.6;
    }

    const snap = this.sim.snapshot;
    const running = this.mode === 'drive' ? this.sim.controls.running : ui.demoAnimations || ui.autoDemo;
    const jetI = this.mode === 'drive' ? this.sim.controls.waterBar / 120 : 0.55;
    this.model.update(this.sim, {
      explode: this.explode,
      cutaway: this.cutaway,
      ghost,
      jetsOn: running && this.mode !== 'steering',
      jetIntensity: jetI,
      muckLoad: this.mode === 'drive' ? (snap.advanceRate > 0 ? 0.4 + snap.chamberFill * 0.6 : 0) : running ? 0.5 : 0,
      dt,
    });

    if (this.mode === 'drive') {
      this.model.root.position.copy(this.sim.position);
      this.model.root.quaternion.copy(this.sim.quaternion);
      const fwd = _v.set(0, 0, 1).applyQuaternion(this.sim.quaternion);
      const front = this.sim.position.clone().addScaledVector(fwd, MACHINE_LENGTH);
      this.world.update(this.sim.path, this.sim.pathVersion, front, this.sim.position);
    } else {
      const spin = !ui.selected && this.mode === 'showroom' && !this.userOrbiting && this.explode < 0.05 && this.introT < 0;
      const target = spin ? this.turntableSpeed : 0;
      this.showroom.turntable.userData.speed = THREE.MathUtils.damp(
        (this.showroom.turntable.userData.speed as number) ?? 0,
        target,
        2,
        dt
      );
      this.showroom.turntable.rotation.y += (this.showroom.turntable.userData.speed as number) * dt;
    }

    if (this.mode === 'drive') {
      this.driveCameraGoal(ui.driveCamera, _v2, this.driveCamTarget);
      if (!this.driveCamInit) {
        this.driveCamPos.copy(_v2);
        this.driveCamInit = true;
        this.camera.position.copy(_v2);
        this.controls.target.copy(this.driveCamTarget);
      }
      const k = 1 - Math.exp(-3.5 * dt);
      this.camera.position.lerp(_v2, k);
      this.controls.target.lerp(this.driveCamTarget, k);
      this.camera.lookAt(this.controls.target);
    } else if (this.introT < 0 && this.camGoal) {
      const k = 1 - Math.exp(-3.2 * dt);
      this.camera.position.lerp(this.camGoal.pos, k);
      this.controls.target.lerp(this.camGoal.target, k);
      if (this.camera.position.distanceTo(this.camGoal.pos) < 0.005) this.camGoal = null;
    }
    if (this.mode !== 'drive') this.controls.update();

    this.updateGuides();
    this.emitHotspots();
    this.emitCallouts();
    this.updateHover(now);

    this.renderer.render(this.scene, this.camera);
  };

  private updateHover(now: number) {
    if (!this.onHoverPart || !this.pointerInside || this.userOrbiting || this.mode !== 'showroom' || !this.ui.introDone) return;
    if (now - this.lastHoverCheck < 90) return;
    this.lastHoverCheck = now;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.model.root, true);
    for (const h of hits) {
      let cur: THREE.Object3D | null = h.object;
      let vis = true;
      while (cur) {
        if (!cur.visible) {
          vis = false;
          break;
        }
        cur = cur.parent;
      }
      if (!vis) continue;
      const lbl = h.object.userData.partLabel as string | undefined;
      const modId = h.object.userData.moduleId as ModuleId | undefined;
      if (lbl && modId) {
        this.onHoverPart({ label: lbl, moduleId: modId, x: this.pointerScreen.x, y: this.pointerScreen.y });
        return;
      }
    }
    this.onHoverPart(null);
  }

  private emitHotspots() {
    if (!this.onHotspots) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const rightPanelW = this.ui.selected ? 416 : 336;
    const rightSafe = w > 980 ? w - rightPanelW : w - 16;
    // Ocultar pins numéricos genéricos cuando están activas las etiquetas detalladas de explosión
    const calloutsActive = this.explode >= 0.32 && this.ui.showLabels;
    const show = this.mode === 'showroom' && this.introT < 0 && this.ui.introDone && !calloutsActive;
    const pts: HotspotPoint[] = [];
    for (const m of MODULES) {
      const a = this.model.anchors[m.id];
      a.getWorldPosition(_v);
      _v.project(this.camera);
      const x = (_v.x * 0.5 + 0.5) * w;
      const y = (-_v.y * 0.5 + 0.5) * h;
      // El menú izquierdo solo ocupa la esquina superior izquierda (y < 365 px); debajo el viewport es libre
      const inLeftNav = w > 980 && x < 282 && y < 365;
      const visible = show && _v.z < 1 && !inLeftNav && x >= 24 && x <= rightSafe && y >= 74 && y <= h - 110;
      pts.push({ id: m.id, x, y, visible });
    }
    this.onHotspots(pts);
  }

  private emitCallouts() {
    if (!this.onCallouts) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const alpha = THREE.MathUtils.clamp((this.explode - 0.3) / 0.18, 0, 1);
    const show = this.mode === 'showroom' && this.introT < 0 && this.ui.introDone && this.ui.showLabels && alpha > 0.02;

    const rightPanelW = this.ui.selected ? 418 : 340;
    const rightSafe = w > 980 ? w - rightPanelW : w - 14;
    const pillW = 264;
    const gapX = 18;
    const rowStep = 34;
    const topMinX = w > 980 ? 286 : 14;
    const botMinX = 24;
    const maxX = Math.max(topMinX, rightSafe - pillW);
    const minY = 76;
    const maxY = h - 126;

    const raw = EXPLODED_CALLOUTS.map((co) => {
      const a = this.model.calloutAnchors[co.id];
      a.getWorldPosition(_v);
      _v.project(this.camera);
      const ax = (_v.x * 0.5 + 0.5) * w;
      const ay = (-_v.y * 0.5 + 0.5) * h;
      const inView = _v.z < 1 && ax > -40 && ax < w + 40 && ay > 40 && ay < h - 40;
      return { co, ax, ay, visible: show && inView };
    });

    // Calcular bandas limpias arriba y abajo de la silueta proyectada para no tapar piezas ni tuberías
    let topAnchorY = h * 0.42;
    let botAnchorY = h * 0.62;
    for (const r of raw) {
      if (!r.visible) continue;
      if (r.ay < topAnchorY) topAnchorY = r.ay;
      if (r.ay > botAnchorY) botAnchorY = r.ay;
    }
    const topBandBase = THREE.MathUtils.clamp(topAnchorY - 48, minY + rowStep, h * 0.33);
    const botBandBase = THREE.MathUtils.clamp(botAnchorY + 34, h * 0.68, maxY - rowStep);

    const outMap = new Map<CalloutSpec['id'], CalloutPoint>();
    const layoutBand = (items: typeof raw, band: 'top' | 'bottom') => {
      const vis = items.filter((r) => r.visible).sort((a, b) => a.ax - b.ax);
      const minXBand = band === 'top' ? topMinX : botMinX;
      // Repartir en 2 filas escalonadas alternando pares/impares para garantizar holgura y evitar cruces
      const rows: (typeof vis)[] = [[], []];
      vis.forEach((r, idx) => rows[idx % 2].push(r));

      for (let ri = 0; ri < 2; ri++) {
        const row = rows[ri];
        if (!row.length) continue;
        const y = THREE.MathUtils.clamp(
          band === 'top' ? topBandBase - ri * rowStep : botBandBase + ri * rowStep,
          minY,
          maxY
        );
        // Posición deseada centrada en ax, luego relajar colisiones izquierda->derecha y derecha->izquierda
        const xs = row.map((r) => THREE.MathUtils.clamp(r.ax - pillW * 0.5, minXBand, maxX));
        for (let i = 1; i < xs.length; i++) {
          if (xs[i] < xs[i - 1] + pillW + gapX) xs[i] = xs[i - 1] + pillW + gapX;
        }
        if (xs[xs.length - 1] > maxX) {
          xs[xs.length - 1] = maxX;
          for (let i = xs.length - 2; i >= 0; i--) {
            if (xs[i] > xs[i + 1] - pillW - gapX) xs[i] = xs[i + 1] - pillW - gapX;
          }
        }
        for (let i = 0; i < row.length; i++) {
          const r = row[i];
          const x = THREE.MathUtils.clamp(xs[i], minXBand, maxX);
          outMap.set(r.co.id, { id: r.co.id, x, y, ax: r.ax, ay: r.ay, visible: true, opacity: alpha });
        }
      }
    };

    layoutBand(raw.filter((r) => r.co.band === 'top'), 'top');
    layoutBand(raw.filter((r) => r.co.band === 'bottom'), 'bottom');

    const pts: CalloutPoint[] = raw.map(
      (r) =>
        outMap.get(r.co.id) ?? {
          id: r.co.id,
          x: r.ax,
          y: r.ay,
          ax: r.ax,
          ay: r.ay,
          visible: false,
          opacity: 0,
        }
    );
    this.onCallouts(pts);
  }

  private onResize = () => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 48 : 34;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.showroom.setSize(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
  };

  resize() {
    this.onResize();
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls.dispose();
    this.model.dispose();
    this.world.dispose();
    this.showroom.dispose();
    this.tex.dispose();
    this.env.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
