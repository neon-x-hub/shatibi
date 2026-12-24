import { AyahLineSegment } from './mask-schema';

interface RectBox {
  l: number;
  t: number;
  r: number;
  b: number;
}

interface GridPoint {
  cx: number;
  cy: number;
  x: number;
  y: number;
}

interface DirectedEdge {
  fromKey: string;
  toCx: number;
  toCy: number;
  toKey: string;
  dir: number; // 0: right, 1: down, 2: left, 3: up
  used: boolean;
}

export interface UnifiedSlabOptions {
  /** Max vertical gap (in mask pixel coords) to bridge seamlessly across consecutive lines. */
  gapBridgePx?: number;
  /** Corner fillet radius (in mask pixel coords). Defaults to 6. */
  cornerRadius?: number;
}

function roundCoord(v: number): number {
  return Math.round(v * 100) / 100;
}

function buildPolygonTracePath(
  loops: GridPoint[][],
  cornerRadius: number
): string {
  const parts: string[] = [];

  for (const loop of loops) {
    if (loop.length < 3) continue;

    // Simplify collinear intermediate vertices along orthogonal sides
    const simple: GridPoint[] = [];
    for (let i = 0; i < loop.length; i++) {
      const prev = loop[(i - 1 + loop.length) % loop.length];
      const curr = loop[i];
      const next = loop[(i + 1) % loop.length];
      const sameX = prev.cx === curr.cx && curr.cx === next.cx;
      const sameY = prev.cy === curr.cy && curr.cy === next.cy;
      if (!sameX && !sameY) {
        simple.push(curr);
      }
    }
    if (simple.length < 3) continue;

    if (cornerRadius <= 0) {
      parts.push(
        `M ${roundCoord(simple[0].x)} ${roundCoord(simple[0].y)} ` +
          simple
            .slice(1)
            .map((p) => `L ${roundCoord(p.x)} ${roundCoord(p.y)}`)
            .join(' ') +
          ' Z'
      );
      continue;
    }

    const n = simple.length;
    const segments: string[] = [];
    let firstStart: { x: number; y: number } | null = null;

    for (let i = 0; i < n; i++) {
      const prev = simple[(i - 1 + n) % n];
      const curr = simple[i];
      const next = simple[(i + 1) % n];

      const dxIn = curr.x - prev.x;
      const dyIn = curr.y - prev.y;
      const lenIn = Math.hypot(dxIn, dyIn);

      const dxOut = next.x - curr.x;
      const dyOut = next.y - curr.y;
      const lenOut = Math.hypot(dxOut, dyOut);

      const r = Math.min(cornerRadius, lenIn * 0.45, lenOut * 0.45);
      if (r < 0.25 || lenIn === 0 || lenOut === 0) {
        if (i === 0) {
          firstStart = { x: curr.x, y: curr.y };
        } else {
          segments.push(`L ${roundCoord(curr.x)} ${roundCoord(curr.y)}`);
        }
        continue;
      }

      const inX = curr.x - (dxIn / lenIn) * r;
      const inY = curr.y - (dyIn / lenIn) * r;
      const outX = curr.x + (dxOut / lenOut) * r;
      const outY = curr.y + (dyOut / lenOut) * r;

      if (i === 0) {
        firstStart = { x: inX, y: inY };
      } else {
        segments.push(`L ${roundCoord(inX)} ${roundCoord(inY)}`);
      }
      segments.push(
        `Q ${roundCoord(curr.x)} ${roundCoord(curr.y)} ${roundCoord(outX)} ${roundCoord(outY)}`
      );
    }

    if (firstStart) {
      parts.push(
        `M ${roundCoord(firstStart.x)} ${roundCoord(firstStart.y)} ${segments.join(' ')} Z`
      );
    }
  }

  return parts.join(' ');
}

/**
 * Merges per-line Ayah segment rectangles into a single continuous outer contour SVG path,
 * eliminating interior horizontal seams across consecutive lines of the same Ayah.
 */
export function buildUnifiedSlabSvgPath(
  segments: readonly AyahLineSegment[] | undefined | null,
  fallbackSvgPath: string,
  options?: UnifiedSlabOptions
): string {
  const gapBridgePx = options?.gapBridgePx ?? 14;
  const cornerRadius = options?.cornerRadius ?? 6;

  if (!segments || segments.length === 0) {
    return fallbackSvgPath;
  }

  const rects: RectBox[] = [];
  for (const s of segments) {
    if (!Array.isArray(s.pixel_rect) || s.pixel_rect.length < 4) continue;
    const [l, t, r, b] = s.pixel_rect;
    if (
      Number.isFinite(l) &&
      Number.isFinite(t) &&
      Number.isFinite(r) &&
      Number.isFinite(b) &&
      r > l &&
      b > t
    ) {
      rects.push({ l, t, r, b });
    }
  }

  if (rects.length === 0) {
    return fallbackSvgPath;
  }

  // Sort top-to-bottom and group rectangles into horizontal line bands
  rects.sort((a, b) => a.t - b.t || a.l - b.l);
  const bands: RectBox[][] = [];
  for (const rect of rects) {
    const lastBand = bands[bands.length - 1];
    if (lastBand && Math.abs(lastBand[0].t - rect.t) <= 3) {
      lastBand.push(rect);
    } else {
      bands.push([rect]);
    }
  }

  // Snap touching / narrow inter-line gaps vertically so consecutive lines share exact Y edges
  for (let i = 0; i < bands.length - 1; i++) {
    const upper = bands[i];
    const lower = bands[i + 1];
    const maxBottom = Math.max(...upper.map((r) => r.b));
    const minTop = Math.min(...lower.map((r) => r.t));
    const gap = minTop - maxBottom;
    if (gap <= gapBridgePx && gap >= -24) {
      const mid = roundCoord((maxBottom + minTop) / 2);
      for (const r of upper) r.b = mid;
      for (const r of lower) r.t = mid;
    }
  }

  // Coordinate-compress rectangles into a tiny exact rectilinear grid
  const xs = Array.from(new Set(rects.flatMap((r) => [r.l, r.r]))).sort((a, b) => a - b);
  const ys = Array.from(new Set(rects.flatMap((r) => [r.t, r.b]))).sort((a, b) => a - b);
  const cols = xs.length - 1;
  const rows = ys.length - 1;
  if (cols <= 0 || rows <= 0) {
    return fallbackSvgPath;
  }

  const filled: boolean[][] = Array.from({ length: rows }, (_, row) => {
    const cy = (ys[row] + ys[row + 1]) / 2;
    return Array.from({ length: cols }, (_, col) => {
      const cx = (xs[col] + xs[col + 1]) / 2;
      return rects.some((r) => cx >= r.l && cx <= r.r && cy >= r.t && cy <= r.b);
    });
  });

  // Collect all exterior directed edges oriented clockwise around filled regions
  const edgesByStart = new Map<string, DirectedEdge[]>();
  const addEdge = (fromCx: number, fromCy: number, toCx: number, toCy: number, dir: number) => {
    const fromKey = `${fromCx},${fromCy}`;
    const toKey = `${toCx},${toCy}`;
    const edge: DirectedEdge = { fromKey, toCx, toCy, toKey, dir, used: false };
    const list = edgesByStart.get(fromKey);
    if (list) list.push(edge);
    else edgesByStart.set(fromKey, [edge]);
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!filled[r][c]) continue;
      if (r === 0 || !filled[r - 1][c]) addEdge(c, r, c + 1, r, 0);
      if (c === cols - 1 || !filled[r][c + 1]) addEdge(c + 1, r, c + 1, r + 1, 1);
      if (r === rows - 1 || !filled[r + 1][c]) addEdge(c + 1, r + 1, c, r + 1, 2);
      if (c === 0 || !filled[r][c - 1]) addEdge(c, r + 1, c, r, 3);
    }
  }

  const allEdges: DirectedEdge[] = [];
  for (const list of edgesByStart.values()) {
    allEdges.push(...list);
  }

  const loops: GridPoint[][] = [];
  for (const startEdge of allEdges) {
    if (startEdge.used) continue;

    const loop: GridPoint[] = [];
    const [startCxStr, startCyStr] = startEdge.fromKey.split(',');
    const startCx = Number(startCxStr);
    const startCy = Number(startCyStr);

    let currEdge: DirectedEdge | undefined = startEdge;
    let currCx = startCx;
    let currCy = startCy;
    let safety = 0;

    while (currEdge && !currEdge.used && safety < allEdges.length + 4) {
      safety++;
      const activeEdge: DirectedEdge = currEdge;
      activeEdge.used = true;
      loop.push({ cx: currCx, cy: currCy, x: xs[currCx], y: ys[currCy] });

      currCx = activeEdge.toCx;
      currCy = activeEdge.toCy;
      if (currCx === startCx && currCy === startCy) break;

      const nextCandidates: DirectedEdge[] | undefined = edgesByStart
        .get(activeEdge.toKey)
        ?.filter((e) => !e.used);
      if (!nextCandidates || nextCandidates.length === 0) break;

      if (nextCandidates.length === 1) {
        currEdge = nextCandidates[0];
      } else {
        // Rightmost turn relative to incoming direction keeps outer contour simple
        const prevDir: number = activeEdge.dir;
        const turnOrder: number[] = [
          (prevDir + 1) % 4,
          prevDir,
          (prevDir + 3) % 4,
          (prevDir + 2) % 4,
        ];
        currEdge =
          nextCandidates.sort(
            (a, b) => turnOrder.indexOf(a.dir) - turnOrder.indexOf(b.dir)
          )[0] ?? nextCandidates[0];
      }
    }

    if (loop.length >= 3) {
      loops.push(loop);
    }
  }

  const path = buildPolygonTracePath(loops, cornerRadius);
  return path.length > 0 ? path : fallbackSvgPath;
}
