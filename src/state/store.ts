import { useSyncExternalStore } from 'react';
import type { ModuleId } from '../sim/machine';

export type Mode = 'showroom' | 'drive' | 'steering';
export type Quality = 'alta' | 'baja';
export type DriveCamera = 'persecucion' | 'seccion' | 'superficie' | 'frente';

export interface UiState {
  mode: Mode;
  introDone: boolean;
  selected: ModuleId | null;
  explode: number; // 0..1
  cutaway: boolean;
  demoAnimations: boolean;
  autoDemo: boolean; // recorrido automático (stand)
  audioOn: boolean;
  quality: Quality;
  driveCamera: DriveCamera;
  showGuides: boolean;
  showLabels: boolean;
  theoryOpen: boolean;
  activeStageId: string | null;
  panelOpen: boolean; // hoja inferior en móvil
}

type Listener = () => void;

function detectQuality(): Quality {
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    if (coarse && small) return 'baja';
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return 'baja';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(r)) return 'baja';
  } catch {
    return 'baja';
  }
  return 'alta';
}

function readStoredQuality(): Quality | null {
  try {
    const v = localStorage.getItem('bicho.quality');
    return v === 'alta' || v === 'baja' ? v : null;
  } catch {
    return null;
  }
}

class Store {
  private state: UiState;
  private listeners = new Set<Listener>();

  constructor() {
    this.state = {
      mode: 'showroom',
      introDone: false,
      selected: null,
      explode: 0,
      cutaway: false,
      demoAnimations: true,
      autoDemo: false,
      audioOn: false,
      quality: readStoredQuality() ?? detectQuality(),
      driveCamera: 'persecucion',
      showGuides: true,
      showLabels: true,
      theoryOpen: false,
      activeStageId: 'neutral',
      panelOpen: true,
    };
  }

  get = () => this.state;

  set = (patch: Partial<UiState>) => {
    this.state = { ...this.state, ...patch };
    if (patch.quality) {
      try {
        localStorage.setItem('bicho.quality', patch.quality);
      } catch {
        /* sin almacenamiento */
      }
    }
    this.listeners.forEach((l) => l());
  };

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
}

export const store = new Store();

export function useUi<T>(selector: (s: UiState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}
