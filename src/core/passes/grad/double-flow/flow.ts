export interface Loss {
  readonly sentence: string;
  readonly insteadWrite?: string;
}

type Leaf = 'none' | 'kept' | Loss;

export type Flow = Leaf | readonly Flow[];

const inParts = (flow: Flow): flow is readonly Flow[] => Array.isArray(flow);

export function whole(flow: Flow): Leaf {
  return inParts(flow) ? flow.map(whole).reduce(joinedLeaves, 'none') : flow;
}

function joinedLeaves(a: Leaf, b: Leaf): Leaf {
  return a === 'none' || (a === 'kept' && b !== 'none') ? b : a;
}

export function joined(a: Flow, b: Flow): Flow {
  if (inParts(a) && inParts(b))
    return a.length === b.length
      ? a.map((part, i) => joined(part, b[i]!))
      : joinedLeaves(whole(a), whole(b));
  if (inParts(a)) return a.map((part) => joined(part, b));
  if (inParts(b)) return b.map((part) => joined(a, part));
  return joinedLeaves(a, b);
}

export function lost(flow: Flow, loss: Loss): Flow {
  if (inParts(flow)) return flow.map((part) => lost(part, loss));
  return flow === 'kept' ? loss : flow;
}

export function lossesOf(flow: Flow): Flow {
  if (inParts(flow)) return flow.map(lossesOf);
  return flow === 'kept' ? 'none' : flow;
}

const partOf = (flow: Flow, i: number): Flow => (inParts(flow) ? (flow[i] ?? whole(flow)) : flow);

export function partsOf(flow: Flow, count: number): readonly Flow[] {
  return Array.from({ length: count }, (_, i) => partOf(flow, i));
}

export function partAt(flow: Flow, at: readonly number[] | undefined): Flow {
  if (at === undefined) return inParts(flow) ? flow.reduce(joined, 'none') : flow;
  return at.length === 1 ? partOf(flow, at[0]!) : at.map((i) => partOf(flow, i));
}

export function withPart(
  flow: Flow,
  count: number | undefined,
  at: readonly number[] | undefined,
  part: Flow,
): Flow {
  if (count === undefined || (at !== undefined && at.length !== 1))
    return joinedLeaves(whole(flow), whole(part));
  return partsOf(flow, count).map((old, i) =>
    at === undefined ? joined(old, part) : i === at[0] ? part : old,
  );
}

export const levelsOf = (value: unknown): string =>
  JSON.stringify(value, (key, x: unknown) =>
    key === 'sentence' || key === 'insteadWrite' ? '' : x,
  );
