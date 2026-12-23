export interface Loss {
  readonly sentence: string;
  readonly insteadWrite?: string;
  readonly bits?: number;
}

export const EVERY_BIT = -1;

type Leaf = 'none' | 'kept' | Loss;

export type Flow = Leaf | readonly Flow[];

const inParts = (flow: Flow): flow is readonly Flow[] => Array.isArray(flow);

export function whole(flow: Flow): Leaf {
  return inParts(flow) ? flow.map(whole).reduce(joinedLeaves, 'none') : flow;
}

const bitsOf = (leaf: Leaf): number => (typeof leaf === 'object' ? (leaf.bits ?? 0) : 0);

function joinedLeaves(a: Leaf, b: Leaf): Leaf {
  const leaf = a === 'none' || (a === 'kept' && b !== 'none') ? b : a;
  const bits = bitsOf(a) | bitsOf(b);
  return typeof leaf === 'object' && bits !== bitsOf(leaf) ? { ...leaf, bits } : leaf;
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

export function mapped(flow: Flow, to: (leaf: Leaf) => Flow): Flow {
  return inParts(flow) ? flow.map((part) => mapped(part, to)) : to(flow);
}

export const lost = (flow: Flow, loss: Loss): Flow =>
  mapped(flow, (leaf) => (leaf === 'kept' ? loss : leaf));

export const lossesOf = (flow: Flow): Flow =>
  mapped(flow, (leaf) => (leaf === 'kept' ? 'none' : leaf));

export const asBits = (flow: Flow, loss: Loss, bits: number): Flow =>
  mapped(lost(flow, loss), (leaf) =>
    typeof leaf === 'object' ? { ...leaf, bits: leaf.bits === undefined ? bits : EVERY_BIT } : leaf,
  );

export const withBits = (flow: Flow, change: (bits: number) => number): Flow =>
  mapped(flow, (leaf) => {
    if (typeof leaf !== 'object' || leaf.bits === undefined) return leaf;
    const bits = change(leaf.bits) | 0;
    return bits === 0 ? 'none' : { ...leaf, bits };
  });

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
  if (count === undefined) return joined(flow, part);
  if (at !== undefined && at.length !== 1) return joinedLeaves(whole(flow), whole(part));
  return partsOf(flow, count).map((old, i) =>
    at === undefined ? joined(old, part) : i === at[0] ? part : old,
  );
}

export const levelsOf = (value: unknown): string =>
  JSON.stringify(value, (key, x: unknown) =>
    key === 'sentence' || key === 'insteadWrite' ? '' : x,
  );
