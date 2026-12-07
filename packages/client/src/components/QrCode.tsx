import { useMemo } from 'react';
import { t } from '../text/id';
import { qrMatrix } from './qr';

// Four light modules around the code, the margin scanners expect.
const QUIET_ZONE = 4;

type Run = { x: number; y: number; width: number };

/** Each row's dark modules merged into horizontal runs, offset by the quiet zone. */
function darkRuns(matrix: boolean[][]): Run[] {
  const runs: Run[] = [];
  matrix.forEach((row, y) => {
    let start = -1;
    row.forEach((dark, x) => {
      if (dark && start === -1) start = x;
      if (start !== -1 && (!dark || x === row.length - 1)) {
        const end = dark ? x + 1 : x;
        runs.push({ x: start + QUIET_ZONE, y: y + QUIET_ZONE, width: end - start });
        start = -1;
      }
    });
  });
  return runs;
}

/** The invite link as a QR code: ink modules on a paper field with its quiet zone. */
export function QrCode({ url, size }: { url: string; size: number }) {
  const matrix = useMemo(() => qrMatrix(url), [url]);
  const runs = useMemo(() => darkRuns(matrix), [matrix]);
  const side = matrix.length + QUIET_ZONE * 2;
  return (
    <svg
      className="qr"
      data-testid="qr"
      data-invite-url={url}
      width={size}
      height={size}
      viewBox={`0 0 ${side} ${side}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={t.lobby.qrLabel}
    >
      <rect className="qr-field" width={side} height={side} />
      {runs.map((run) => (
        <rect
          key={`${run.x}-${run.y}`}
          className="qr-module"
          x={run.x}
          y={run.y}
          width={run.width}
          height={1}
        />
      ))}
    </svg>
  );
}
