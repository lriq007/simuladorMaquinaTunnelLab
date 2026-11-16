import { store, useUi, type Mode } from '../state/store';
import { Icon } from './common';

const TABS: { id: Mode; label: string; key: string }[] = [
  { id: 'showroom', label: 'Máquina', key: '1' },
  { id: 'drive', label: 'Conducir', key: '2' },
  { id: 'steering', label: 'Dirección', key: '3' },
];

export function TopBar(props: { onToggleAudio: () => void; onFullscreen: () => void }) {
  const mode = useUi((s) => s.mode);
  const audioOn = useUi((s) => s.audioOn);
  const quality = useUi((s) => s.quality);
  const logo = `${import.meta.env.BASE_URL}brand/logo-negativo.png`;
  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo-mask" role="img" aria-label="B.I.C.H.O. by Tunnel Lab" style={{ maskImage: `url(${logo})`, WebkitMaskImage: `url(${logo})` }} />
        <span className="divider" />
        <span className="t-label sub">Simulador</span>
      </div>
      <nav className="tabs" role="tablist" aria-label="Modo">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            className="tab"
            aria-selected={mode === t.id}
            onClick={() => store.set({ mode: t.id, introDone: true, autoDemo: false, selected: t.id === 'showroom' ? store.get().selected : null })}
          >
            <span className="k">0{t.key}</span>
            {t.label}
          </button>
        ))}
      </nav>
      <div className="tools">
        <button
          type="button"
          className="icon-btn opt"
          title={quality === 'alta' ? 'Calidad alta (cambiar a baja)' : 'Calidad baja (cambiar a alta)'}
          onClick={() => store.set({ quality: quality === 'alta' ? 'baja' : 'alta' })}
        >
          <Icon.quality />
          <span className="lbl">{quality === 'alta' ? 'Alta' : 'Baja'}</span>
        </button>
        <button type="button" className="icon-btn" aria-pressed={audioOn} title="Sonido (M)" onClick={props.onToggleAudio}>
          {audioOn ? <Icon.soundOn /> : <Icon.soundOff />}
        </button>
        <button type="button" className="icon-btn opt" title="Pantalla completa (F)" onClick={props.onFullscreen}>
          <Icon.full />
        </button>
      </div>
    </header>
  );
}
