import { describe, expect, it } from 'bun:test';
import {
  agreesWithTypeScript,
  typescriptValue,
  fragmentProgram,
} from '../../../testing/typescript-value.js';
import { compileModule } from '../../oracle.js';
import { lowerForBackend } from '../../emit.js';
import { wgslBackend } from '../../backends/wgsl.js';
import { glslEs300Backend } from '../../backends/glsl.js';
import { bothTake } from '../../../testing/both-halves.js';
import { f32T, i32T, voidT, type Expr, type ModuleDecl } from '../../ir/index.js';
import { unrollLoops } from './unroll.js';

const LEVELS = [undefined, 'O0', 'O1', 'O2'] as const;

function everyEmitAgreesWithTypeScript(body: string, before: string): string {
  const { module, wgsl } = agreesWithTypeScript(body, before).result;
  const want = typescriptValue(fragmentProgram(body, before));
  for (const backend of [wgslBackend, glslEs300Backend])
    for (const level of LEVELS) {
      const emitted = compileModule(lowerForBackend(module, backend, level), { precision: 'f32' });
      const drawn = emitted.fns['fs']!([0, 0]) as unknown as readonly number[];
      expect([backend.id, level, drawn[0]]).toEqual([backend.id, level, want]);
    }
  return wgsl!;
}

const HELPERS = `
class P { a: f32 = 1.; b: f32 = 2.; }
let g: f32 = 1.;
function bump(p: P): f32 { let s = 0.; for (let i: i32 = 0; i < 9; i++) { p.a = p.a + 1.; s = s + p.a; } return s; }
function bumpG(): f32 { let s = 0.; for (let i: i32 = 0; i < 9; i++) { g = g + 1.; s = s + g; } return s; }
function heavy(y: f32): f32 { let s = y; for (let i: i32 = 0; i < 20; i++) { s = s + y * f32(i); } return s; }
function copyOf(p: P, v: f32): P { const r = new P(); r.a = p.a * 10. + v; return r; }
function fromG(v: f32): P { const r = new P(); r.a = g * 10. + v; return r; }
function drain(h: f32): f32 { let s = 0.; for (let i: i32 = 0; i < 12; i++) { s = s + h * f32(i); } return s; }
`;

describe('a read of a struct field stays before the call that writes what it read', () => {
  it('when the callee writes through its argument', () => {
    everyEmitAgreesWithTypeScript(
      'const q = new P(); q.a = 3.; const r = copyOf(q, 5.); const z = bump(q); return r.a + z * 100.;',
      HELPERS,
    );
  });

  it('when the callee writes a module variable', () => {
    everyEmitAgreesWithTypeScript(
      'const r = fromG(5.); const z = bumpG(); return r.a + z * 100.;',
      HELPERS,
    );
  });
});

describe('the guard of a producer reads the condition after everything that writes it', () => {
  const chain = (condition: string): string =>
    `let r = z; if (${condition}) { r = r + drain(h); } else { r = 7. + z; } return r;`;

  it('guards a producer when nothing writes the condition', () => {
    const wgsl = everyEmitAgreesWithTypeScript(
      `const h = heavy(uvx); const z = bump(new P()); ${chain('uvx > 0.5')}`,
      `${HELPERS}let uvx: f32 = 1.;\n`,
    );
    expect(wgsl).toContain('_guard0');
  });

  it('when a call writes the field that the condition reads', () => {
    everyEmitAgreesWithTypeScript(
      `const q = new P(); const h = heavy(2.); const z = bump(q); ${chain('q.a > 9.5')}`,
      HELPERS,
    );
  });

  it('when a call writes the module variable that the condition reads', () => {
    everyEmitAgreesWithTypeScript(
      `const h = heavy(2.); const z = bumpG(); ${chain('g > 9.5')}`,
      HELPERS,
    );
  });

  it('when an assignment writes the field that the condition reads, as before', () => {
    everyEmitAgreesWithTypeScript(
      'const q = new P(); return choose(q) + q.a;',
      `${HELPERS}function choose(q: P): f32 { const h = heavy(2.); const z = 1.; q.a = q.a + 9.; ${chain('q.a > 9.5')} }\n`,
    );
  });
});

describe('a parameter that has the name of a module variable hides no write of either', () => {
  const NAMED = `${HELPERS}
function setG(v: f32): f32 { g = g + v; return g; }
function named(g: P): f32 { g.a = g.a + 1.; return setG(2.); }
`;

  it('when a copy of the module variable is read after the call', () => {
    everyEmitAgreesWithTypeScript(
      'const q = new P(); const c = g; const z = named(q); return c + z * 10. + q.a * 100.;',
      NAMED,
    );
  });

  it('when the module variable is read before the call in one expression', () => {
    everyEmitAgreesWithTypeScript('const q = new P(); return g + named(q) + g * 10.;', NAMED);
  });

  it('when the argument is a local of a function that is called twice', () => {
    everyEmitAgreesWithTypeScript(
      'const k = own(); return k + own() + g * 100.;',
      `${NAMED}function own(): f32 { const g = new P(); return named(g); }\n`,
    );
  });
});

describe('a read of shared memory stays before the barrier that follows it', () => {
  const held = (barrier: string): string =>
    bothTake(`"use typeshade";
declare const xs: storage<f32[], "read_write">;
let w: workgroup<f32>;
class P { a: f32 = 1.; b: f32 = 2.; }
@compute([4]) export function main(id: builtin<"global_invocation_id">): void {
  const p = new P(); p.a = w; p.b = xs[0];
  const copy = w;
  ${barrier}
  xs[id.x + 1] = p.a + p.b + copy;
}
`)
      .result.wgsl!.split(/workgroupBarrier\(\);\s*storageBarrier\(\);/)
      .at(-1)!;

  it('sees the read move past the statement when there is no barrier', () => {
    expect(held('')).toMatch(/\+ w\)/);
  });

  it('keeps it before a barrier of the entry', () => {
    const after = held('workgroupBarrier(); storageBarrier();');
    expect(after).not.toMatch(/\bw\b|xs\[0\]/);
  });
});

describe('unrollLoops', () => {
  it('keeps a loop whose body calls a function that writes the counter', () => {
    const i: Expr = { op: 'varref', type: i32T, name: 'i' };
    const int = (value: number): Expr => ({ op: 'lit', type: i32T, value });
    const next = (e: Expr): Expr => ({ op: 'binop', type: i32T, bop: '+', a: e, b: int(1) });
    const p: Expr = { op: 'param', type: i32T, name: 'p' };
    const n: Expr = { op: 'varref', type: f32T, name: 'n' };
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'skip',
          params: [{ name: 'p', type: i32T, mode: 'inout' }],
          ret: voidT,
          body: [{ s: 'assign', target: p, expr: next(p) }],
        },
        {
          name: 'f',
          params: [],
          ret: f32T,
          body: [
            { s: 'var', name: 'n', type: f32T, init: { op: 'lit', type: f32T, value: 0 } },
            {
              s: 'for',
              init: { s: 'var', name: 'i', type: i32T, init: int(0) },
              cond: {
                op: 'compare',
                type: { kind: 'scalar', scalar: 'bool' },
                cop: '<',
                a: i,
                b: int(4),
              },
              update: { s: 'assign', target: i, expr: next(i) },
              body: [
                { s: 'call', expr: { op: 'call', type: voidT, fn: 'skip', args: [i] } },
                { s: 'assignOp', bop: '+', target: n, expr: { op: 'lit', type: f32T, value: 1 } },
              ],
            },
            { s: 'return', expr: n },
          ],
        },
      ],
    };
    expect(unrollLoops(m).funcs[1]!.body).toEqual(m.funcs[1]!.body);
  });
});
