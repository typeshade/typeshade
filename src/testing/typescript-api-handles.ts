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

type Requester = { requestBytesSync: (method: string, payload: unknown) => unknown };

// Why: 7.1's sync API sends each request through the private channel of its client, and it offers no counter.
export function countRequests<T>(
  api: API,
  run: () => T,
): { readonly value: T; readonly requests: ReadonlyMap<string, number> } {
  const channel = Reflect.get(Reflect.get(api, 'client') as object, 'channel') as Requester;
  const requests = new Map<string, number>();
  const send = channel.requestBytesSync;
  channel.requestBytesSync = (method, payload) => {
    requests.set(method, (requests.get(method) ?? 0) + 1);
    return send.call(channel, method, payload);
  };
  try {
    return { value: run(), requests };
  } finally {
    channel.requestBytesSync = send;
  }
}

export function requestTotal(requests: ReadonlyMap<string, number>): number {
  return [...requests.values()].reduce((sum, count) => sum + count, 0);
}
