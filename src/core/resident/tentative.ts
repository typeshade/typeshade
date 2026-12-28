import type { ResidentArrayState } from '../resident.js';

let tentative: (() => void)[] | undefined;

export const fixedHere = new Set<ResidentArrayState>();

export function isOpenHere(state: ResidentArrayState): boolean {
  return state.open !== undefined || fixedHere.has(state);
}

export function tentatively<T>(check: () => T): T {
  const outer = tentative;
  const undo: (() => void)[] = [];
  tentative = undo;
  try {
    const r = check();
    tentative = outer;
    if (outer === undefined) fixedHere.clear();
    else outer.push(...undo);
    return r;
  } catch (e) {
    tentative = outer;
    for (const u of undo.reverse()) u();
    throw e;
  }
}

export function onUndo(state: ResidentArrayState, undo: () => void): void {
  if (tentative === undefined) return;
  fixedHere.add(state);
  tentative.push(undo);
}
