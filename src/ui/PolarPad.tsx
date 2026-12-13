import { useRef, useState, type PointerEvent } from 'react';
import type { RisleyKinematicsResult } from '../sim/risleyKinematics';

/**
 * Diagrama polar de la dirección Risley, en el espacio del piloto
 * (x = derecha de la máquina, y = arriba). Arrastrar apunta la máquina.
 * Vector de la cuña 1 + vector de la cuña 2 = resultante.
 */
export function PolarPad(props: {
  alphaDeg: number;
  maxTiltDeg?: number;
  kin: RisleyKinematicsResult;
  /** Objetivo pedido (puede diferir de la resultante mientras los anillos giran). */
  target?: { azimuthDeg: number; tiltDeg: number };
  size?: number;
  onSteer: (pilotAzimuthDeg: number, tiltDeg: number) => void;
}) {
  const { alphaDeg, kin, target, onSteer } = props;
  const size = props.size ?? 200;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState(false);
  const c = size / 2;
  const rMax = size / 2 - 22;
  const maxTilt = Math.max(props.maxTiltDeg ?? alphaDeg * 2, 0.1);
  const k = rMax / maxTilt;
  // Escalar el vector de la cuña 1 al radio medio para que nunca tape las etiquetas IZQ/DER
  const wScale = alphaDeg > maxTilt * 0.6 ? (maxTilt * 0.5) / alphaDeg : 1;

  // espejo en x: +X local = izquierda del piloto
  const p1 = { x: c - kin.v1.x * wScale * k, y: c - kin.v1.y * wScale * k };
  const p2 = { x: c - kin.resultant.x * k, y: c - kin.resultant.y * k };
  const tgt = target
    ? {
        x: c + Math.cos((target.azimuthDeg * Math.PI) / 180) * target.tiltDeg * k,
        y: c - Math.sin((target.azimuthDeg * Math.PI) / 180) * target.tiltDeg * k,
      }
    : null;

  const steer = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const px = ((cx - r.left) / r.width) * size - c;
    const py = c - ((cy - r.top) / r.height) * size;
    const rr = Math.min(Math.hypot(px, py), rMax);
    const tilt = (rr / rMax) * maxTilt;
    const az = ((Math.atan2(py, px) * 180) / Math.PI + 360) % 360;
    onSteer(az, tilt < maxTilt * 0.04 ? 0 : tilt);
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(true);
    steer(e.clientX, e.clientY);
  };
  const move = (e: PointerEvent<SVGSVGElement>) => drag && steer(e.clientX, e.clientY);
  const up = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setDrag(false);
  };

  const CUNA1_ORANGE = '#EF8B01';
  const CUNA2_SILVER = '#B3B6BF';
  const WHITE = '#FFFFFF';
  const GRID = 'rgba(179,182,191,0.25)';
  const label = { fill: '#7d8190', fontSize: 9, fontFamily: 'Blinker, sans-serif', letterSpacing: '0.12em' };

  return (
    <svg
      ref={svgRef}
      className="pad"
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      role="application"
      aria-label="Diagrama de dirección. Arrastre para apuntar la máquina."
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <defs>
        {[
          ['a1', CUNA1_ORANGE],
          ['a2', CUNA2_SILVER],
          ['ar', WHITE],
        ].map(([id, col]) => (
          <marker key={id} id={`pp-${id}`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0 0L8 4L0 8z" fill={col} />
          </marker>
        ))}
      </defs>
      {/* Envolvente real: 2α (máximo) y α */}
      <circle cx={c} cy={c} r={rMax} fill="none" stroke={GRID} />
      <circle cx={c} cy={c} r={rMax / 2} fill="none" stroke={GRID} strokeDasharray="2 3" />
      <line x1={c - rMax - 6} y1={c} x2={c + rMax + 6} y2={c} stroke={GRID} />
      <line x1={c} y1={c - rMax - 6} x2={c} y2={c + rMax + 6} stroke={GRID} />
      <text x={c} y={10} textAnchor="middle" {...label}>
        ARRIBA
      </text>
      <text x={c} y={size - 3} textAnchor="middle" {...label}>
        ABAJO
      </text>
      <text x={size - 6} y={c - 7} textAnchor="end" {...label}>
        DER
      </text>
      <text x={6} y={c - 7} textAnchor="start" {...label}>
        IZQ
      </text>
      <text x={c + rMax * 0.72 + 2} y={c - rMax * 0.72 - 2} {...label}>
        {maxTilt.toFixed(0)}°
      </text>

      {tgt && <rect x={tgt.x - 5} y={tgt.y - 5} width={10} height={10} fill="none" stroke={WHITE} strokeDasharray="2 2" />}

      <line x1={c} y1={c} x2={p1.x} y2={p1.y} stroke={CUNA1_ORANGE} strokeWidth={2.2} markerEnd="url(#pp-a1)" />
      <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={CUNA2_SILVER} strokeWidth={2.2} markerEnd="url(#pp-a2)" />
      {kin.tiltDeg > 0.2 && <line x1={c} y1={c} x2={p2.x} y2={p2.y} stroke={WHITE} strokeWidth={2.6} markerEnd="url(#pp-ar)" />}
      <rect x={c - 2.5} y={c - 2.5} width={5} height={5} fill="#B3B6BF" />
      <rect x={p2.x - 4.5} y={p2.y - 4.5} width={9} height={9} fill={WHITE} />
    </svg>
  );
}
