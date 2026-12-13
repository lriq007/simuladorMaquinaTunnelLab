import { useCallback, useEffect, useRef, useState } from 'react';
import { audio } from './audio/engine';
import { MAX_STEER_TILT_DEG, MODULES } from './sim/machine';
import { sim } from './sim/instance';
import { store, useUi } from './state/store';
import { BichoScene, type CalloutPoint, type HotspotPoint, type HoverPartInfo, type IntroPhase } from './three/BichoScene';
import { DrivePanel } from './ui/Drive';
import { Hotspots } from './ui/Hotspots';
import { Intro } from './ui/Intro';
import { ShowroomPanel } from './ui/Showroom';
import { SteeringPanel } from './ui/Steering';
import { TopBar } from './ui/TopBar';

const IDLE_MS = 45_000;
const DEMO_STEP_MS = 7_000;

function Stage({ onError, onIntroPhase }: { onError: () => void; onIntroPhase: (p: IntroPhase) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const hotspotSink = useRef<((p: HotspotPoint[]) => void) | null>(null);
  const calloutSink = useRef<((p: CalloutPoint[]) => void) | null>(null);
  const hoverSink = useRef<((p: HoverPartInfo | null) => void) | null>(null);
  const quality = useUi((s) => s.quality);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let scene: BichoScene | null = null;
    try {
      scene = new BichoScene(el, sim, store.get(), { onContextLost: onError });
    } catch (err) {
      console.error(err);
      onError();
      return;
    }
    if (import.meta.env.DEV) (window as unknown as { __bicho: unknown }).__bicho = scene;
    scene.onHotspots = (pts) => hotspotSink.current?.(pts);
    scene.onCallouts = (pts) => calloutSink.current?.(pts);
    scene.onHoverPart = (info) => hoverSink.current?.(info);
    scene.onRealGeometry = (ok) => {
      if (ok) console.info('[BICHO] Geometría real cargada desde models/bicho-v4.glb');
    };
    scene.onIntroPhase = onIntroPhase;
    const unsub = store.subscribe(() => scene?.setUi(store.get()));
    return () => {
      unsub();
      scene?.dispose();
    };
  }, [quality, onError, onIntroPhase]);

  const register = useCallback((fn: (p: HotspotPoint[]) => void) => {
    hotspotSink.current = fn;
  }, []);
  const registerCallouts = useCallback((fn: (p: CalloutPoint[]) => void) => {
    calloutSink.current = fn;
  }, []);
  const registerHover = useCallback((fn: (p: HoverPartInfo | null) => void) => {
    hoverSink.current = fn;
  }, []);

  return (
    <>
      <div ref={ref} className="stage" aria-label="Vista 3D de B.I.C.H.O." />
      <Hotspots register={register} registerCallouts={registerCallouts} registerHover={registerHover} />
    </>
  );
}

export default function App() {
  const mode = useUi((s) => s.mode);
  const introDone = useUi((s) => s.introDone);
  const [glError, setGlError] = useState(false);
  const [introPhase, setIntroPhase] = useState<IntroPhase>(introDone ? 'ready' : 'loading');
  const onError = useCallback(() => setGlError(true), []);

  const toggleAudio = useCallback(async () => {
    const on = !store.get().audioOn;
    store.set({ audioOn: on });
    try {
      if (on) await audio.start();
      else await audio.stop();
    } catch {
      store.set({ audioOn: false });
    }
  }, []);

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  // ------------------------------------------------ teclado
  useEffect(() => {
    const held = new Set<string>();
    const onDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const k = e.key.toLowerCase();
      if (t && (t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (t && t.tagName === 'INPUT') {
        const type = (t as HTMLInputElement).type;
        if (type !== 'range' || k.startsWith('arrow')) return;
      }
      const s = store.get();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && s.mode !== 'showroom') {
        held.add(k);
        if (k.startsWith('arrow')) e.preventDefault();
        return;
      }
      if (e.repeat) return;
      if (k === '1') store.set({ mode: 'showroom', introDone: true, autoDemo: false });
      else if (k === '2') store.set({ mode: 'drive', introDone: true, autoDemo: false, selected: null });
      else if (k === '3') store.set({ mode: 'steering', introDone: true, autoDemo: false, selected: null });
      else if (k === 'm') toggleAudio();
      else if (k === 'f') fullscreen();
      else if (k === 'c' && s.mode === 'showroom') store.set({ cutaway: !s.cutaway });
      else if (k === 'x') sim.setPilotSteer(0, 0);
      else if (k === 'escape' && s.mode === 'showroom') store.set({ selected: null });
      else if (k === ' ' && s.mode === 'drive') {
        e.preventDefault();
        sim.controls.running = !sim.controls.running;
      } else if (k === 'r') {
        if (s.mode === 'drive') sim.reset();
        else store.set({ selected: null, explode: 0, cutaway: false });
      } else if (k === 'q' && s.mode === 'drive') sim.controls.throttle = Math.max(0, sim.controls.throttle - 0.1);
      else if (k === 'e' && s.mode === 'drive') sim.controls.throttle = Math.min(1, sim.controls.throttle + 0.1);
    };
    const onUp = (e: KeyboardEvent) => held.delete(e.key.toLowerCase());
    const blur = () => held.clear();
    // Dirección con teclado: mueve el objetivo a 5°/s
    const id = window.setInterval(() => {
      if (!held.size) return;
      const c = sim.controls;
      const az = (c.steerAzimuthDeg * Math.PI) / 180;
      let x = Math.cos(az) * c.steerTiltDeg;
      let y = Math.sin(az) * c.steerTiltDeg;
      const step = 5 * 0.05;
      if (held.has('d') || held.has('arrowright')) x += step;
      if (held.has('a') || held.has('arrowleft')) x -= step;
      if (held.has('w') || held.has('arrowup')) y += step;
      if (held.has('s') || held.has('arrowdown')) y -= step;
      const tilt = Math.min(Math.hypot(x, y), MAX_STEER_TILT_DEG);
      const naz = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      sim.setPilotSteer(naz, tilt);
      store.set({ activeStageId: null });
    }, 50);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', blur);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', blur);
    };
  }, [toggleAudio, fullscreen]);

  // ------------------------------------------------ inactividad → recorrido automático
  useEffect(() => {
    let last = Date.now();
    const poke = () => {
      last = Date.now();
      if (store.get().autoDemo) store.set({ autoDemo: false });
    };
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    evs.forEach((ev) => window.addEventListener(ev, poke, { passive: true }));
    const id = window.setInterval(() => {
      const s = store.get();
      if (!s.autoDemo && Date.now() - last > IDLE_MS && (s.mode === 'showroom' || !s.introDone) && !sim.controls.running) {
        store.set({ autoDemo: true, introDone: true, mode: 'showroom', demoAnimations: true });
      }
    }, 1000);
    return () => {
      evs.forEach((ev) => window.removeEventListener(ev, poke));
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let i = 0;
    const id = window.setInterval(() => {
      const s = store.get();
      if (!s.autoDemo) return;
      const seq = [null, ...MODULES.map((m) => m.id)];
      i = (i + 1) % seq.length;
      store.set({ selected: seq[i], cutaway: seq[i] === 'propulsion' || seq[i] === 'muck', explode: seq[i] === 'direccion' ? 0.5 : 0 });
    }, DEMO_STEP_MS);
    return () => window.clearInterval(id);
  }, []);

  // ------------------------------------------------ demostración de dirección en el showroom
  useEffect(() => {
    const seq: [number, number][] = [
      [90, 9],
      [0, 9],
      [270, 9],
      [180, 9],
      [0, 0],
    ];
    let i = 0;
    const id = window.setInterval(() => {
      const s = store.get();
      if (s.mode !== 'showroom' || !(s.demoAnimations || s.autoDemo)) return;
      const [az, t] = seq[i++ % seq.length];
      sim.setPilotSteer(az, Math.min(t, MAX_STEER_TILT_DEG));
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  // Al entrar a conducir (en el pozo) o a dirección, sincronizar los anillos a pose neutra recta y vista sin explotar
  useEffect(() => {
    if ((mode === 'drive' && sim.distance === 0) || mode === 'steering') {
      sim.setPilotSteer(0, 0);
      sim.theta1 = sim.theta1Target;
      sim.phi = sim.phiTarget;
      sim.step(0, { advance: false });
      if (mode === 'steering') store.set({ activeStageId: 'neutral', explode: 0 });
    }
  }, [mode]);

  // ------------------------------------------------ audio
  useEffect(() => {
    let lastPsi = sim.controls.bagPsi;
    const id = window.setInterval(() => {
      const s = store.get();
      if (!s.audioOn) return;
      const snap = sim.snapshot;
      const c = sim.controls;
      const dPsi = Math.abs(c.bagPsi - lastPsi);
      lastPsi = c.bagPsi;
      if (s.mode === 'drive') {
        audio.update({
          tracks: c.running ? c.throttle * (snap.stall ? 0.3 : 1) : 0,
          cutterRpm: c.running ? c.rpm : 0,
          water: c.running ? c.waterBar / 120 : 0,
          rings: snap.ringsMoving,
          bagDelta: dPsi / 3,
          master: 1,
        });
      } else {
        const demo = s.mode === 'showroom' && (s.demoAnimations || s.autoDemo);
        audio.update({
          tracks: demo ? 0.3 : 0,
          cutterRpm: demo ? 20 : 0,
          water: demo ? 0.25 : 0,
          rings: snap.ringsMoving,
          bagDelta: 0,
          master: 0.8,
        });
      }
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="app">
      <Stage onError={onError} onIntroPhase={setIntroPhase} />
      <div className="layer">
        <TopBar onToggleAudio={toggleAudio} onFullscreen={fullscreen} />
        {introDone && mode === 'showroom' && <ShowroomPanel />}
        {introDone && mode === 'drive' && <DrivePanel />}
        {introDone && mode === 'steering' && <SteeringPanel />}
        {!introDone && <Intro phase={introPhase} />}
      </div>
      {glError && (
        <div className="fallback">
          <div>
            <div className="t-title" style={{ fontSize: 22, marginBottom: 10 }}>
              Vista 3D no disponible
            </div>
            <p style={{ color: 'var(--text-2)', maxWidth: 420 }}>
              Este navegador no pudo iniciar WebGL. Active la aceleración por hardware o abra el simulador en Chrome, Edge o Safari actualizados.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
