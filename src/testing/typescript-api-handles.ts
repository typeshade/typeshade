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

const COUNTED = new Set<PropertyKey>(['requestSync', 'requestBinarySync']);

// Why: 7.1's sync API sends each request through the private transport of its client and offers no counter.
export function countRequests<T>(
  api: API,
  run: () => T,
): { readonly value: T; readonly requests: ReadonlyMap<string, number> } {
  const client = Reflect.get(api, 'client') as object;
  const transport = Reflect.get(client, 'transport') as object;
  const requests = new Map<string, number>();
  const counting = new Proxy(transport, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      if (!COUNTED.has(key)) return value.bind(target) as unknown;
      return (method: string, payload: unknown) => {
        requests.set(method, (requests.get(method) ?? 0) + 1);
        return Reflect.apply(value, target, [method, payload]);
      };
    },
  });
  Reflect.set(client, 'transport', counting);
  try {
    return { value: run(), requests };
  } finally {
    Reflect.set(client, 'transport', transport);
  }
}

export function requestTotal(requests: ReadonlyMap<string, number>): number {
  return [...requests.values()].reduce((sum, count) => sum + count, 0);
}
