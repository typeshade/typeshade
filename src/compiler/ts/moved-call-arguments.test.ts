// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';

const DECLARATIONS = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
class Acc { v: f32 = 1.;
  add(x: f32): f32 { this.v += x; return this.v; }
  opt(x: f32): f32 | undefined { this.v += x; return this.v; }
  mul(x: f32): f32 { return this.v * x; }
}
let ga: array<f32, 2> = [1., 2.];
let gz: array<f32, 2> = [1., 2.];
let n: f32 = 0.;
function maybe(): f32 | undefined { ga = [31., 41.]; n += 10.; return 7.; }
function poke(): f32 | undefined { gz[0] = 50.; gz[1] = 60.; return 1.; }
function read(p: Acc, x: f32): f32 { return p.v * x; }
function sum(p: array<f32, 2>, x: f32): f32 { return p[0] + p[1] + x; }
function u(k: f32): f32 | vec2 { n = n * 2. + k; if (k > 5.) { return vec2(k, n); } return k + n; }
function len(x: f32 | vec2): f32 { if (typeof x === "number") { return x; } return x.x * 10. + x.y; }
`;

const REFERENCES: readonly (readonly [string, string, number])[] = [
  ['the object of a method', 'out[0] = acc.mul(acc.opt(2.) ?? 1.);', 9],
  ['the object of a method, and a plain call', 'out[0] = acc.mul(acc.add(2.));', 9],
  ['an object argument', 'out[0] = read(acc, acc.opt(2.) ?? 1.);', 9],
  ['a module array', 'out[0] = sum(gz, poke() ?? 2.);', 111],
  [
    'a captured variable',
    'let c = 1.; const up = (): f32 | undefined => { c += 1.; return c; }; ' +
      'const use = (x: f32): f32 => c * 10. + x; out[0] = use(up() ?? 1.);',
    22,
  ],
];

const UNIONS: readonly (readonly [string, string, number])[] = [
  ['a moved call before a union', 'const y = (maybe() ?? 3.) + u(1.); out[0] = len(y);', 29],
  ['a read before a union', 'const y = n + u(1.); out[0] = len(y);', 2],
  [
    'a union and a read before a moved call',
    'const x = u(1.); const y = x + (ga[0] + (maybe() ?? 2.)); out[0] = len(y);',
    10,
  ],
  [
    'a call that replaces the union on its right',
    'let x = u(1.); const h = (): f32 | undefined => { x = vec2(5., 6.); return 1.; }; ' +
      'const y = (h() ?? 2.) + x; out[0] = len(y);',
    67,
  ],
  [
    'a call that replaces the union on its left',
    'let x = u(1.); const h = (): f32 | undefined => { x = vec2(5., 6.); return 1.; }; ' +
      'x += h() ?? 2.; out[0] = len(x);',
    3,
  ],
];

const program = (body: string): string =>
  `${DECLARATIONS}@compute([1, 1, 1]) export function k(): void {\n  const acc = new Acc(); ${body}\n}\n`;

function gives(body: string, want: number): string {
  const { result } = bothTake(program(body));
  for (const make of [compileModule, compileModuleJs]) {
    const cpu = make(result.module);
    const out = [0];
    cpu.setBinding('out', out);
    cpu.dispatch('k', 1);
    expect(out, make.name).toEqual([want]);
  }
  return result.wgsl ?? '';
}

describe('an argument that a function takes by reference (Rule 7.9, #2746)', () => {
  for (const [name, body, want] of REFERENCES)
    it(`${name} is read when the function runs`, () => {
      gives(body, want);
    });

  it('an array that a later argument replaces is the one from before the call', () => {
    gives('out[0] = sum(ga, maybe() ?? 1.);', 1 + 2 + 7);
  });
});

describe('the operands of an operator on a union (Rule 7.9, #2746)', () => {
  for (const [name, body, want] of UNIONS)
    it(`run in the order they are written: ${name}`, () => {
      gives(body, want);
    });

  it('get no temporary where no operand runs code', () => {
    const wgsl = gives('const x = u(1.); const y = n + x; out[0] = len(y);', 3);
    expect(wgsl.slice(wgsl.indexOf('fn k('))).not.toMatch(/_opt|_seq/);
  });
});
