import type { LinkedFile, MappedSpan, Piece, ProgramFile } from './types.js';

export function spanMap(
  pieces: readonly Piece[],
  linkedOf: ReadonlyMap<ProgramFile, LinkedFile>,
): (start: number, end: number) => MappedSpan | undefined {
  const pieceAt = (offset: number): Piece | undefined => {
    let lo = 0;
    let hi = pieces.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const p = pieces[mid]!;
      if (offset < p.at) hi = mid - 1;
      else if (offset >= p.at + p.length) lo = mid + 1;
      else return p;
    }
    return undefined;
  };
  return (start, end) => {
    const first = pieceAt(start) ?? pieceAt(start - 1);
    if (first === undefined || first.file === undefined) return undefined;
    const from =
      first.anchor !== undefined
        ? first.anchor.start
        : first.from + Math.min(start - first.at, first.length);
    const endOf = (p: Piece, offset: number): number =>
      p.anchor !== undefined ? p.anchor.end : p.from + Math.min(offset - p.at, p.length);
    let to = from;
    if (end > start) {
      const last = pieceAt(end - 1);
      to =
        last !== undefined && last.file === first.file
          ? endOf(last, end)
          : endOf(first, first.at + first.length);
    }
    return { file: linkedOf.get(first.file)!, start: from, end: Math.max(from, to) };
  };
}
