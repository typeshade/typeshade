import type { Expr } from '../../../core/ir/nodes.js';

export type Step = string;

export interface Place {
  readonly root: string;
  readonly path: readonly Step[];
}

export const ANY = '[*]';
export const MODULE = '%';

export const isUnknown = (s: Step): boolean => s.startsWith('[*');

export function stepOfIndex(idx: Expr, steady: ReadonlySet<string>): Step {
  if (idx.op === 'lit') return `[${String(idx.value)}]`;
  return (idx.op === 'varref' || idx.op === 'param') && steady.has(idx.name)
    ? `[*${idx.name}]`
    : ANY;
}

export function placeOf(e: Expr, steady: ReadonlySet<string> = new Set()): Place | undefined {
  const path: Step[] = [];
  let at = e;
  for (;;) {
    if (at.op === 'varref' || at.op === 'param') return { root: at.name, path: path.reverse() };
    if (at.op === 'member') path.push(`.${at.field}`);
    else if (at.op === 'index') path.push(stepOfIndex(at.idx, steady));
    else return undefined;
    at = at.base;
  }
}

export function hiddenPlaceOf(e: Expr): Place | undefined {
  const place = placeOf(e);
  return place && { root: MODULE + place.root, path: place.path };
}

export const keyOf = (p: Place): string => p.root + p.path.join('');

export const mayMeet = (a: readonly Step[], b: readonly Step[]): boolean =>
  a.slice(0, b.length).every((s, i) => s === b[i] || isUnknown(s) || isUnknown(b[i]!));

export const surelyWithin = (inner: Place, outer: Place): boolean =>
  inner.root === outer.root &&
  inner.path.length > outer.path.length &&
  outer.path.every((s, i) => s !== ANY && s === inner.path[i]);
