import { type Frame, boxInFrustum, distanceToBox } from './camera';
import type { Tile } from './format';

export interface Cut {
  draw: Tile[];
  missing: { tile: Tile; distance: number }[];
  fallback: boolean;
}

export const screenError = (tile: Tile, frame: Frame) => {
  const d = Math.max(distanceToBox(frame.eye, tile.lo, tile.hi), 1e-3);
  return (tile.error * frame.height) / (2 * d * Math.tan(frame.fovY / 2));
};

export function selectCut(root: Tile, frame: Frame, threshold: number, resident: (t: Tile) => boolean): Cut {
  const cut: Cut = { draw: [], missing: [], fallback: false };
  const visit = (t: Tile) => {
    if (threshold > 0 ? screenError(t, frame) <= threshold || t.children.length === 0 : t.children.length === 0) {
      cut.draw.push(t);
      return;
    }
    const kids = t.children.filter((c) => boxInFrustum(frame.planes, c.lo, c.hi));
    const missing = kids.filter((c) => !resident(c));
    if (missing.length === 0) {
      for (const k of kids) visit(k);
      return;
    }
    cut.draw.push(t);
    cut.fallback = true;
    for (const m of missing) cut.missing.push({ tile: m, distance: distanceToBox(frame.eye, m.lo, m.hi) });
  };
  if (boxInFrustum(frame.planes, root.lo, root.hi)) visit(root);
  return cut;
}
