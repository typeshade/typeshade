import { describe, expect, it } from 'bun:test';
import { inline } from '../../../emit-prod.js';
import { bothTake } from '../../../testing/both-halves.js';
import { wgslBackend } from '../../backends/wgsl.js';
import { emitModule, emitModuleLowered } from '../../emit.js';
import type { Expr, ModuleDecl, Stmt } from '../../ir/index.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { compileModule } from '../../oracle.js';
import { mapExpr } from '../opt/ir-transform.js';

const u32 = { kind: 'scalar', scalar: 'u32' } as const;
const FUEL = 'fuel';
const LIMIT = 500;

const add = (place: Expr): Expr => ({
  op: 'call',
  type: u32,
  fn: 'atomicAdd',
  args: [place, { op: 'lit', type: u32, value: 1 }],
});

const outOfFuel: Stmt = {
  s: 'if',
  arms: [
    {
      cond: {
        op: 'compare',
        type: { kind: 'scalar', scalar: 'bool' },
        cop: '>',
        a: add({ op: 'varref', type: u32, name: FUEL }),
        b: { op: 'lit', type: u32, value: LIMIT },
      },
      body: [{ s: 'break' }],
    },
  ],
};

function withAnotherInvocationThatAddsOneAfterEachRead(m: ModuleDecl): ModuleDecl {
  const read = (e: Expr): Expr =>
    mapExpr(e, (x) => (x.op === 'call' && x.fn === 'atomicLoad' ? add(x.args[0]!) : x));
  const stmt = (s: Stmt): Stmt => {
    const out = mapStmtExpr(s, read, stmt);
    return out.s === 'for' ? { ...out, body: [outOfFuel, ...out.body] } : out;
  };
  return { ...m, funcs: m.funcs.map((f) => ({ ...f, body: f.body.map(stmt) })) };
}

function valueOf(m: ModuleDecl): number {
  const cpu = compileModule(withAnotherInvocationThatAddsOneAfterEachRead(m), { gpuStubs: true });
  const out = [0];
  cpu.setBinding(FUEL, 0);
  cpu.setBinding('cnt', 0);
  cpu.setBinding('outp', out);
  cpu.dispatch('main', [1, 1, 1]);
  return out[0]!;
}

const READS: Readonly<Record<string, string>> = {
  'a direct load': '',
  'a storage atomic': 'function rf(): u32 { return atomicLoad(cnt); }',
  'a storage atomic, two calls deep':
    'function r0(): u32 { return atomicLoad(cnt); } function rf(): u32 { return r0(); }',
  'a workgroup atomic': 'function rf(): u32 { return atomicLoad(w); }',
  'a storage atomic, in a body of two statements':
    'function rf(): u32 { const a = atomicLoad(cnt); return a + a * 0; }',
  'a storage atomic, in a function that is passed':
    'function r0(): u32 { return atomicLoad(cnt); } function hold(g: () => u32): u32 { return g(); } function rf(): u32 { return hold(r0); }',
};

const FORMS: Readonly<Record<string, readonly [body: string, value: number]>> = {
  'the test of a while loop': ['let o: u32 = 0; while (rf() < 5) { o += 1; }', 5],
  'a part of the test of a for loop': [
    'let o: u32 = 0; for (let i: u32 = 0; i < 20 && rf() < 5; i++) { o += i; }',
    10,
  ],
  'the body of a loop that ends on it': [
    'let o: u32 = 0; for (let i: u32 = 0; i < 40; i++) { const t = rf(); if (t > 7) { break; } o += t; }',
    28,
  ],
  'a costly choice in the test of a loop': [
    'let o: u32 = 0; for (let i: u32 = 0; i < 30 && (n > 2 ? pu(rf()) : 7) < 20; i++) { o += 1; }',
    7,
  ],
  'two statements': ['const a = rf() * n; const b = rf() * n; let o = b * 100 + a;', 300],
  'one expression': ['let o = rf() + rf() * 10;', 10],
  'two arms and the statement after them': [
    'let o: u32 = 0; if (n > 2) { o = rf() * n; } else { o = rf() * n; } o += rf() * n;',
    3,
  ],
  'the fields of an object, in another order': [
    'let p: P = { a: 0, b: 0 }; p.b = rf(); p.a = rf(); let o = p.a * 10 + p.b;',
    10,
  ],
  'an argument that the callee reads twice': ['let o = sq(rf()) + sq(rf());', 2],
  'two arguments that the callee reads in another order': ['let o = swapped(rf(), rf());', 10],
  'an argument between two reads': ['let o = rf() * 10 + twice(rf()) + rf() * 100;', 206],
  'an argument that the callee does not read': [
    'let o = ignoring(rf(), 4); o = o * 100 + rf();',
    2401,
  ],
  'an arm of a choice in an arm that is not taken': [
    'const a = n > 2 ? 9 : (rf() < n ? rf() : n); let o = a * 10 + rf();',
    90,
  ],
  'a choice on the right of an && that is not taken': [
    'let o: u32 = 0; if (n > 5 && (n > 1 ? rf() : 0) > 0) { o = 1; } o = o * 10 + rf();',
    0,
  ],
  'an argument of a call that a guard skips': [
    'let o: u32 = 0; if (n > 5 && twice(rf()) > 0) { o = 1; } o += rf();',
    0,
  ],
};

const program = (read: string, form: string): string => {
  const body = read === '' ? form.replaceAll('rf()', 'atomicLoad(cnt)') : form;
  return `"use typeshade";
declare const cnt: storage<atomic<u32>, "read_write">;
declare const outp: storage<u32[], "read_write">;
let w: workgroup<atomic<u32>>;
interface P { a: u32; b: u32 }
function sq(x: u32): u32 { return x * x + x; }
function swapped(a: u32, b: u32): u32 { return b * 10 + a; }
function ignoring(a: u32, b: u32): u32 { const y = b * 3; return y + y; }
function twice(x: u32): u32 { const y = x * 3; return y + y; }
function pu(a: u32): u32 { let s: u32 = 0; for (let i: u32 = 0; i < 3; i++) { if (a > i) { s += a; } } return s; }
${read}
export function f(n: u32): u32 { ${body} return o; }
@compute([1]) export function main(id: builtin<"global_invocation_id">): void { outp[id.x] = f(id.x + 3); }
`;
};

const loweredAt = (m: ModuleDecl, how: string): ModuleDecl =>
  how.startsWith('inline')
    ? emitModuleLowered(m, wgslBackend, {
        plugins: [inline(how === 'inline' ? {} : { opaque: 'all' })],
      }).lowered
    : emitModuleLowered(m, wgslBackend, undefined, how as 'O0').lowered;

describe('a call of a helper that loads an atomic reads it each time it is written', () => {
  for (const [name, read] of Object.entries(READS))
    it(name, () => {
      const wrong: string[] = [];
      for (const [form, [body, want]] of Object.entries(FORMS)) {
        const { module } = bothTake(program(read, body)).result;
        for (const how of ['O0', 'O1', 'O2', 'inline', 'inline all']) {
          const got = valueOf(loweredAt(module, how));
          if (got !== want) wrong.push(`${form}, ${how}: ${got}, not ${want}`);
        }
      }
      expect(wrong).toEqual([]);
    });
});

describe('a helper that loads no atomic', () => {
  it('still leaves the loop that reads it', () => {
    const body = 'let o: u32 = 0; for (let i: u32 = 0; i < 100; i++) { o += pu(n) * i; }';
    const { module } = bothTake(program('', body)).result;
    expect(emitModule(module, wgslBackend)).toContain('let _licm0 = pu(n);');
  });

  it('is still inlined, where the function around it reads its argument twice', () => {
    const { module } = bothTake(program('', 'let o = sq(pu(n)) + sq(n);')).result;
    const text = emitModule(module, wgslBackend, { plugins: [inline()] });
    expect(text).not.toContain('fn sq');
    expect(text).not.toContain('fn pu');
  });
});

describe('a choice in an arm of a choice', () => {
  const HEAD = `"use typeshade";
let wu: workgroup<u32>;
declare const cnt: storage<atomic<u32>, "read_write">;
declare const outp: storage<u32[], "read_write">;
function rf(): u32 { return atomicLoad(cnt); }
function pu(a: u32): u32 { let s: u32 = 0; for (let i: u32 = 0; i < 3; i++) { if (a > i) { s += a; } } return s; }
`;
  const main = (value: string): string =>
    bothTake(
      `${HEAD}@compute([1]) export function main(id: builtin<"global_invocation_id">): void { const n = id.x; outp[n] = ${value}; }`,
    ).result.wgsl!;

  it('runs a workgroupUniformLoad ahead of the test, in uniform control flow', () => {
    const text = main(
      'workgroupUniformLoad(wu) > 7 ? 9 : (workgroupUniformLoad(wu) > 1 ? pu(n) : 0)',
    );
    const lines = text.split('\n').filter((line) => line.includes('workgroupUniformLoad(&wu)'));
    expect(lines.map((line) => line.search(/\S/))).toEqual([2, 2]);
  });

  it('nests less deep than Tint takes, for 140 arms that load an atomic', () => {
    const arms = Array.from({ length: 140 }, (_, i) => `n === ${i} ? rf() : `).join('');
    const text = main(`${arms}0`);
    let depth = 0;
    let deepest = 0;
    let chain = 0;
    for (const line of text.split('\n')) {
      chain = line.includes('} else if') ? chain + 1 : line.includes('if (') ? 0 : chain;
      depth += line.split('{').length - line.split('}').length;
      deepest = Math.max(deepest, depth + chain);
    }
    expect(deepest).toBeLessThan(127);
  });
});
