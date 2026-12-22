import { rng } from '../issue-1261-differential/rng.js';

const F = Math.fround;

interface Constant {
  readonly text: string;
  readonly value: number;
  readonly exact: number;
  readonly typed: boolean;
  readonly named?: boolean;
}

export interface ConstantProgram {
  readonly body: string;
  readonly result: 'f32' | 'i32';
  readonly value: number;
}

const WRITTEN = [
  ...['0.1', '0.7', '2.2', '1.', '3.', '0.35', '0.08', '5.', '0.02', '7.', '10.'],
  ...['16777217.', '16777216.', '33554433.', '1e-3', '0.3333333', '1234567.8'],
  ...['0.', '1e-50'],
] as const;

const APPLY: Readonly<Record<string, (a: number, b: number) => number>> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '%': (a, b) => a % b,
};

const COMPARE: Readonly<Record<string, (a: number, b: number) => boolean>> = {
  '<': (a, b) => a < b,
  '>=': (a, b) => a >= b,
};

class NoCompileTimeValue extends Error {}

function combine(op: string, a: Constant, b: Constant): Constant {
  const typed = a.typed || b.typed;
  const held = typed ? F : Number;
  const value = held(APPLY[op]!(held(a.value), held(b.value)));
  if (!Number.isFinite(F(value))) throw new NoCompileTimeValue();
  const exact = APPLY[op]!(a.exact, b.exact);
  return {
    text: `(${a.text} ${op} ${b.text})`,
    value,
    exact,
    typed,
    named: a.named === true || b.named === true,
  };
}

export function constantProgram(seed: number): ConstantProgram | undefined {
  try {
    return generated(seed);
  } catch (error) {
    if (error instanceof NoCompileTimeValue) return undefined;
    throw error;
  }
}

function generated(seed: number): ConstantProgram | undefined {
  const next = rng(seed);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
  const written = (): Constant => {
    const text = pick(WRITTEN);
    return { text, value: Number(text), exact: Number(text), typed: false };
  };
  const converted = (): Constant => {
    const c = written();
    return { text: `f32(${c.text})`, value: F(c.value), exact: c.exact, typed: true };
  };
  const tree = (depth: number, leaf: () => Constant): Constant => {
    if (depth === 0 || next() < 0.2) return leaf();
    if (next() < 0.2) {
      const a = tree(depth - 1, leaf);
      return { ...a, text: `(-${a.text})`, value: -a.value, exact: -a.exact };
    }
    const a = tree(depth - 1, leaf);
    return combine(pick(Object.keys(APPLY)), a, tree(depth - 1, leaf));
  };
  const names: Constant[] = [];
  const lines: string[] = [];
  for (let i = 0; i < 1 + Math.floor(next() * 3); i++) {
    const kind = next();
    const init = kind < 0.35 || kind >= 0.65 ? tree(1, written) : converted();
    const annotated = kind < 0.35;
    lines.push(`const k${String(i)}${annotated ? ': f32' : ''} = ${init.text};`);
    names.push({
      text: `k${String(i)}`,
      value: annotated ? F(init.value) : init.value,
      exact: init.exact,
      typed: annotated || init.typed,
      named: true,
    });
  }
  const leaf = (): Constant => {
    const kind = next();
    return kind < 0.6 ? pick(names) : kind < 0.75 ? converted() : written();
  };
  const e = tree(3, leaf);
  const form = next();
  const end = (line: string): string => [...lines, line].join(' ');
  if (form < 0.45) return { body: end(`return ${e.text};`), result: 'f32', value: F(e.value) };
  if (form < 0.75) {
    if (![e.value, e.exact].every((x) => Math.abs(x) < 2e9)) return undefined;
    const value = Math.trunc(e.typed ? F(e.value) : e.value) + 0;
    return { body: end(`return i32(${e.text});`), result: 'i32', value };
  }
  const g = tree(1, leaf);
  const op = pick(Object.keys(COMPARE));
  const held = [e, g].some((c) => c.typed || c.named === true) ? F : Number;
  const value = COMPARE[op]!(held(e.value), held(g.value)) ? 1 : 0;
  return { body: end(`return ${e.text} ${op} ${g.text} ? 1 : 0;`), result: 'i32', value };
}
