import { useId } from 'react';

/**
 * The scenery behind a screen: a sky with clouds over a dotted hill, or a dotted cream or teal
 * cloth. It is fixed behind the page, takes no part in the layout and is hidden from assistive
 * technology.
 */
export type BackdropKind = 'sky' | 'cream' | 'teal';

const CLOUDS: [number, number, number][] = [
  [150, 120, 40],
  [560, 70, 30],
  [760, 210, 24],
  [980, 140, 46],
  [1180, 60, 28],
  [420, 250, 22],
];

function Cloud({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <ellipse cx={x} cy={y} rx={r * 1.6} ry={r * 0.8} />
      <circle cx={x - r * 0.6} cy={y - r * 0.4} r={r * 0.6} />
      <circle cx={x + r * 0.3} cy={y - r * 0.6} r={r * 0.75} />
    </g>
  );
}

function Sky({ id }: { id: string }) {
  return (
    <>
      <svg
        className="backdrop-clouds"
        viewBox="0 0 1280 300"
        preserveAspectRatio="xMidYMin slice"
        focusable="false"
      >
        <g className="backdrop-cloud">
          {CLOUDS.map(([x, y, r]) => (
            <Cloud key={`${x}-${y}`} x={x} y={y} r={r} />
          ))}
        </g>
      </svg>
      <svg
        className="backdrop-hill"
        viewBox="0 0 1280 200"
        preserveAspectRatio="xMidYMin slice"
        focusable="false"
      >
        <defs>
          <pattern id={id} width="28" height="28" patternUnits="userSpaceOnUse">
            <circle className="backdrop-grass-dot" cx="7" cy="7" r="3" />
            <circle className="backdrop-grass-dot" cx="21" cy="21" r="3" />
          </pattern>
        </defs>
        <path className="backdrop-grass" d="M0 50 Q320 0 640 20 T1280 30 V200 H0 Z" />
        <path d="M0 50 Q320 0 640 20 T1280 30 V200 H0 Z" fill={`url(#${id})`} />
      </svg>
    </>
  );
}

function Dots({ id, kind }: { id: string; kind: 'cream' | 'teal' }) {
  const gap = kind === 'teal' ? 34 : 30;
  const r = kind === 'teal' ? 5 : 4;
  return (
    <svg className="backdrop-dots" focusable="false">
      <defs>
        <pattern id={id} width={gap} height={gap} patternUnits="userSpaceOnUse">
          <circle className="backdrop-dot" cx={gap / 4} cy={gap / 4} r={r} />
          <circle className="backdrop-dot" cx={(gap * 3) / 4} cy={(gap * 3) / 4} r={r} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

export function Backdrop({ kind }: { kind: BackdropKind }) {
  const id = useId().replace(/:/g, '');
  return (
    <div className={`backdrop backdrop-${kind}`} aria-hidden="true" data-backdrop={kind}>
      {kind === 'sky' ? <Sky id={`${id}-hill`} /> : <Dots id={`${id}-dots`} kind={kind} />}
    </div>
  );
}
