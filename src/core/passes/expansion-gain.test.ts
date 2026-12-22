import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import type { FuncDecl, ModuleDecl, Stmt } from '../ir/index.js';
import { eachStmtExpr } from '../ir/visit.js';
import { MAX_EXPANSION_GROWTH, expansionPays, nodeCount } from './expansion-gain.js';
import { restructureCalls } from './restructure-calls.js';

const ALL = (n: number): string =>
  Array.from({ length: n }, (_, i) => `a = a * 0.5 + p[${i}] * x + a;`).join(' ');

const compiled = (n: number, body: string, reads: string, helpers = ''): ModuleDecl =>
  bothTake(`"use typeshade";
declare const input: storage<array<f32>>;
declare const output: storage<array<f32>, "read_write">;
${helpers}
function produce(base: u32): array<f32, ${n}> {
  let p: array<f32, ${n}> = fill<f32, ${n}>(0.);
  for (let i: u32 = 0; i < ${n}; i++) { ${body} }
  return p;
}
function consume(p: array<f32, ${n}>, x: f32): f32 {
  let a = 0.;
  if (x > 1.) { a = p[0] * x; } else { a = p[1] - x; }
  ${reads}
  a = a * 0.5 + x * a - x; a = a + p[0] * a - x * 3.; a = a - p[1] * x + a * 2.;
  return a;
}
@compute([1]) export function main(): void {
  output[0] = consume(produce(0), output[1]);
  output[2] = consume(produce(${n}), output[3]);
}`).result.module;

const fusedOf = (m: ModuleDecl): FuncDecl =>
  restructureCalls(m).funcs.find((f) => f.name.endsWith('_fused'))!;

const hasALoop = (f: FuncDecl): boolean => {
  let found = false;
  const visit = (s: Stmt): void => {
    if (s.s === 'for') found = true;
    eachStmtExpr(s, () => {}, visit);
  };
  f.body.forEach(visit);
  return found;
};

const timed = (run: () => FuncDecl): { ms: number; helper: FuncDecl } => {
  const start = performance.now();
  const helper = run();
  return { ms: performance.now() - start, helper };
};

const LIGHT = 'const k = input[base + i]; p[i] = k * k + k;';

describe('a producer loop is expanded only for a gain (issue 2218)', () => {
  it('fewer storage loads', () => {
    expect(hasALoop(fusedOf(compiled(12, LIGHT, '')))).toBe(false);
  });

  it('the same loads, and no array left', () => {
    expect(hasALoop(fusedOf(compiled(4, LIGHT, ALL(4))))).toBe(false);
  });

  it('keeps the loop where the consumer indexes the array at run time, so the array stays', () => {
    const reads = 'for (let q: u32 = 0; q < 12; q++) { a = a * 0.5 + p[q] * x; }';
    expect(hasALoop(fusedOf(compiled(12, LIGHT, reads)))).toBe(true);
  });

  it('keeps the loop where the copies grow the helper past the bound', () => {
    const work =
      'const k = input[base + i]; const s = k * 2. + 1.; p[i] = s * k + k * 3. - s / 7. + s * s;';
    const m = compiled(12, work, ALL(12));
    expect(hasALoop(fusedOf(m))).toBe(true);
  });

  it('refuses a helper one node past the bound, and takes one at the bound', () => {
    const kept = fusedOf(compiled(12, LIGHT, '')) as FuncDecl;
    const m = { ...compiled(12, LIGHT, ''), funcs: [] };
    const grown = (nodes: number): FuncDecl => ({
      ...kept,
      body: Array.from({ length: nodes }, (_, i) => ({
        s: 'let' as const,
        name: `g${i}`,
        expr: {
          op: 'lit' as const,
          type: { kind: 'scalar' as const, scalar: 'f32' as const },
          value: i,
        },
      })),
    });
    const at = nodeCount(kept) + MAX_EXPANSION_GROWTH;
    expect(expansionPays(kept, grown(at), m)).toBe(true);
    expect(expansionPays(kept, grown(at + 1), m)).toBe(false);
  });

  it('counts the loads of a deep chain of helpers once for each helper', () => {
    const depth = 40;
    const chain = Array.from({ length: depth }, (_, i) => {
      const below = i === 0 ? 'input[0]' : `d${i - 1}(r)`;
      return `function d${i}(x: f32): f32 { let r = x; if (x > ${i}.) { r = x * 0.5; } return r + ${below} * ${below}; }`;
    }).join('\n');
    const m = compiled(12, LIGHT, `a = a + d${depth - 1}(a);`, chain);
    const { ms, helper } = timed(() => fusedOf(m));
    expect(hasALoop(helper)).toBe(false);
    expect(ms).toBeLessThan(20_000);
  });
});
