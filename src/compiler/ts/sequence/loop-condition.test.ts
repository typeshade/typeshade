// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../../core/backends/glsl.js';
import { wgslBackend } from '../../../core/backends/wgsl.js';
import { emitModuleLowered, type EmitPlugin } from '../../../core/emit.js';
import type { ModuleDecl } from '../../../core/ir/index.js';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';
import { typescriptModule } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const HEAD = `"use typeshade";
class Cell { v: f32 = 0.; tick(): f32 { this.v += 1.; return this.v; } }
class M { v: f32 = 0.; get p(): f32 { this.v += 1.; return this.v; } }
interface R { a: f32; b: f32 }
type Tg = { k: 'a'; x: f32 } | { k: 'b'; y: f32 };
let n: f32 = 0.;
function step(d: Cell): f32 { d.v += 1.; return d.v; }
function id(d: Cell): Cell { return d; }
function same(q: array<Cell, 2>): array<Cell, 2> { return q; }
function mored(p: array<Cell, 2>): f32 { p[0].v += 1.; return p[0].v; }
function gm(m: M): f32 { return m.p; }
function bump(): f32 { n += 1.; return n; }
function pu(a: f32): f32 { let s: f32 = 0.; for (let i: u32 = 0; i < 3; i++) { if (a > f32(i)) { s += a; } } return s; }
function pick(k: f32): f32 { return k > 0. ? pu(k) : 7.; }
function pr(k: f32): R { return { a: k, b: k * 2. }; }
function first(r: R): f32 { return r.a; }
function tg(x: f32): Tg { if (x > 0.) { return { k: 'b', y: x }; } return { k: 'a', x: 5. }; }
function rt(t: Tg): f32 { switch (t.k) { case 'a': return t.x; case 'b': return t.y; default: return 0.; } }
`;

const CALLS: Readonly<Record<string, string>> = {
  'no call': 'r',
  'a call that writes': 'step(d)',
  'a call of a call': 'step(id(d))',
  'an array that a call returns': 'mored(same(q))',
  'a getter that writes, in a function': 'gm(m)',
  'a getter that writes': 'm.p',
  'a method': 'd.tick()',
  'a module variable': 'bump()',
};

const LIMITS: Readonly<Record<string, string>> = {
  'an arm with a call': '(k > 0. ? pu(k) : 7.)',
  'an arm of many operations': '(k > 0. ? k * k + k * k + k * k - k * k - k + 0.5 : 7.)',
  'an arm that is an object': 'first(k > 0. ? pr(k) : pr(6.))',
  'an arm of f64': 'f32(k > 0. ? f64(k) * f64(k) + f64(k) : f64(7.))',
  'a cheap arm': '(k > 0. ? k : 7.)',
  'a choice in an argument': 'max((k > 0. ? pu(k) : 7.), 0.)',
  'a choice in a function': 'pick(k)',
  'a union': 'rt(tg(k))',
  'the right of &&': '(k > 0. && pu(k) > 0. ? 1. : 7.)',
};

const LOOPS: Readonly<Record<string, (call: string, limit: string) => string>> = {
  while: (a, b) => `while (${a} < ${b}) { r += 1.; k = 1.; }`,
  'while, the call on the right': (a, b) => `while (${b} > ${a}) { r += 1.; k = 1.; }`,
  for: (a, b) => `for (let i: u32 = 0; i < 9 && ${a} < ${b}; i++) { r += 1.; k = 1.; }`,
  'a loop in a loop with continue and break': (a, b) =>
    `for (let j: u32 = 0; j < 2; j++) { r = 0.; k = 0.; while (${a} < ${b}) { r += 1.; if (r > 3.) { break; } if (r < 2.) { continue; } k = 1.; } }`,
};

const program = (loop: string): string => `${HEAD}export function f(): f32 {
  let r: f32 = 0.; let k: f32 = 0.; const d = new Cell(); const m = new M();
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  ${loop}
  return r * 100. + d.v + m.v + q[0].v + n;
}
@fragment export function fs(): vec4 { return vec4(f(), 0., 0., 1.); }
`;

const numbers = { f32: Math.fround, f64: (x: number) => x, max: Math.max };

function targetsOf(module: ModuleDecl): readonly (readonly [string, ModuleDecl])[] {
  let glsl: ModuleDecl | undefined;
  const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (glsl = m) };
  emitGlslModule(module, 'fragment', { plugins: [capture] });
  return [
    ['the CPU', module],
    ...(['O0', 'O2'] as const).map(
      (level) =>
        [
          `WGSL at ${level}`,
          emitModuleLowered(module, wgslBackend, undefined, level).lowered,
        ] as const,
    ),
    ['GLSL', glsl!],
  ];
}

const valueOf = (m: ModuleDecl): number => compileModule(m).fns['f']!() as number;

describe('the test of a loop runs on every iteration on each target', () => {
  for (const [call, a] of Object.entries(CALLS))
    it(`with ${call}`, () => {
      const wrong: string[] = [];
      for (const [limit, b] of Object.entries(LIMITS))
        for (const [form, loop] of Object.entries(LOOPS)) {
          const source = program(loop(a, b));
          const { module } =
            limit === 'an arm with a call' && form === 'while'
              ? bothTake(source).result
              : compile(source);
          const want = typescriptModule(source, numbers)['f']!();
          for (const [target, lowered] of targetsOf(module)) {
            const got = valueOf(lowered);
            if (got !== want) wrong.push(`${form}, ${limit}, ${target}: ${got}, not ${want}`);
          }
        }
      expect(wrong).toEqual([]);
    });
});

describe('a test that the target can keep in the header', () => {
  it('stays there', () => {
    const { result } = bothTake(program('while (r < (k > 0. ? k : 7.)) { r += 1.; k = 1.; }'));
    expect(result.wgsl).toContain('(r < select(7.0, k, (k > 0.0)))');
  });

  it('leaves it where an arm reads the counter', () => {
    const loop = 'for (let i: u32 = 0; i < (i > 2 ? u32(pu(1.)) : 6); i++) { r += 1.; }';
    const { result } = bothTake(program(loop));
    for (const [target, lowered] of targetsOf(result.module))
      expect(valueOf(lowered), target).toBe(300);
  });
});

describe('a test that can discard', () => {
  const emitted = (test: string): readonly string[] => {
    const { result } = bothTake(`"use typeshade";
let n: f32 = 0.;
function clip(x: f32): f32 { if (x > 3.5) { discard; } return x; }
function bump(): f32 { n += 1.; return n; }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  let i: f32 = uv.x; while (${test}) { i += 1.; } return vec4(i, n, 0., 1.);
}
`);
    const wgsl = result.wgsl!.slice(result.wgsl!.indexOf('fn fs'));
    const glsl = emitGlslModule(result.module, 'fragment');
    return [wgsl, glsl.slice(glsl.indexOf('void main'))];
  };
  const inOrder = (text: string, words: readonly string[]): boolean =>
    words.every((w, i) => i === 0 || text.indexOf(words[i - 1]!) < text.indexOf(w)) &&
    words.every((w) => text.split(w).length === 2);

  it('discards before or after the write beside it, as written', () => {
    for (const text of emitted('clip(i) + bump() < 6.'))
      expect(inOrder(text, ['clip(i)', 'bump()', 'break;']) || text).toBe(true);
    for (const text of emitted('bump() + clip(i) < 6.'))
      expect(inOrder(text, ['bump()', 'clip(i)', 'break;']) || text).toBe(true);
  });

  it('discards only in the arm that holds the call', () => {
    for (const test of ['(i > 1. ? clip(i) : 1.) < 3.', '(i > 1. ? clip(i) + bump() : 1.) < 3.'])
      for (const text of emitted(test))
        expect(text).toMatch(/for \([^]*if \(+i > 1\.0\)+ \{[^}]*clip\(i\)[^}]*\} else[^]*break;/);
  });

  it('stays in the header where nothing writes', () => {
    for (const text of emitted('clip(i) < 3.')) expect(text).toMatch(/for \(.*clip\(i\) < 3\.0/);
  });
});
