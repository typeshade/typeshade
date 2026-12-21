import type { API } from 'typescript/sync';

export function heldSourceFiles(api: API): number {
  return sizeOfMap(api, 'activeSourceFileLeases');
}

export function heldSnapshots(api: API): number {
  return sizeOfMap(api, 'activeSnapshots');
}

// Why: 7.1's sync API keeps its live leases and snapshots in private maps and exposes no count.
function sizeOfMap(api: API, field: string): number {
  const held: unknown = Reflect.get(api, field);
  if (!(held instanceof Map)) throw new Error(`The API holds no map named ${field}.`);
  return held.size;
}
