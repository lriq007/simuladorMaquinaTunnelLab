import { useState } from 'react';
import { HERO_STATS } from '../sim/machine';
import { store } from '../state/store';
import type { IntroPhase } from '../three/BichoScene';

export function Intro({ phase = 'ready' }: { phase?: IntroPhase }) {
  const [leaving, setLeaving] = useState(false);
  const logo = `${import.meta.env.BASE_URL}brand/logo-negativo.png`;
  const go = (mode: 'showroom' | 'drive') => {
    setLeaving(true);
    window.setTimeout(() => store.set({ introDone: true, mode }), 450);
  };

  if (phase !== 'ready') {
    return (
      <div className="intro-status" role="status" aria-live="polite">
        <span className="sq" />
        <span className="t-label">
          {phase === 'loading' ? 'Cargando modelo 3D B.I.C.H.O.…' : 'Ensamblando B.I.C.H.O.…'}
        </span>
        {phase === 'assembling' && (
          <button type="button" className="btn sm" onClick={() => go('showroom')}>
            Omitir
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`intro${leaving ? ' out' : ''}`}>
      <div className="kicker">
        <span className="sq" />
        <span className="t-label">Tunnel LAB · Universidad del Desarrollo · Not-a-Boring Competition 2027</span>
      </div>
      <span className="logo logo-mask" role="img" aria-label="B.I.C.H.O. by Tunnel Lab" style={{ maskImage: `url(${logo})`, WebkitMaskImage: `url(${logo})` }} />
      <p className="lead">
        Tuneladora eléctrica alámbrica de Ø500 mm (Ensamble 2). Cabezal erosionador con ducha de agua, director de 2 cuñas tipo F-35, propulsión por bolsa toroidal + 10 orugas en estrella y casing plegable tipo obturador.
      </p>
      <div className="hero-stats">
        {HERO_STATS.map((s) => (
          <div key={s.caption}>
            <div className="t-num">
              {s.value}
              {s.unit && <small>{s.unit}</small>}
            </div>
            <div className="t-label" style={{ marginTop: 8 }}>
              {s.caption}
            </div>
          </div>
        ))}
      </div>
      <div className="actions">
        <button type="button" className="btn primary" onClick={() => go('showroom')} autoFocus>
          Explorar la máquina
        </button>
        <button type="button" className="btn" onClick={() => go('drive')}>
          Conducir
        </button>
      </div>
    </div>
  );
}
