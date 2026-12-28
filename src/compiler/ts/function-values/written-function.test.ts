// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
let log: i32 = 0;
function half(a: f32): f32 { return a / 2.; }
function c(): boolean { log = log * 10 + 3; return true; }
class Box { k: f32; constructor(k: f32) { this.k = k; } m(a: f32): f32 { return a * this.k; } bump(a: f32): f32 { this.k = this.k + 1.; return a + this.k; } }
function mk(): Box { log = log * 10 + 8; return new Box(3.); }
function id(b: Box): Box { log = log * 10 + 1; return b; }
class W { b: Box; constructor() { this.b = new Box(4.); } }
function mkw(): W { log = log * 10 + 9; return new W(); }
`;

const program = (body: string): string =>
  `${head}function go(p: boolean): vec4 {
  const xs: array<f32, 3> = [1., 2., 3.];
${body}
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return go(uv.x > 0.5); }
`;

const UV: number[][] = [[0.75, 0.25]];

function runs(body: string, expected: number[]): void {
  const { result } = bothTake(program(body), { allowedWarnings: ['log is written in '] });
  expect(result.eval('fs', UV)).toEqual(expected);
  expect(compileModuleJs(result.module).fns['fs']!(...UV)).toEqual(expected);
}

describe('a method read as a value evaluates its receiver once, where it is read (Rule 7.9)', () => {
  it('xs.map(mk().m) calls mk once', () => {
    runs(
      `  const ys = xs.map(mk().m);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [8, 3, 6, 9],
    );
  });

  it('const h = mk().m calls mk once, however often h is called', () => {
    runs(
      `  const h = mk().m;
  const a = h(1.) + h(2.);
  return vec4(f32(log), a, 0., 0.);`,
      [8, 9, 0, 0],
    );
  });

  it('xs.map(c() ? mk().m : half) calls c, then mk, once each', () => {
    runs(
      `  const ys = xs.map(c() ? mk().m : half);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [38, 3, 6, 9],
    );
  });

  it('xs.map(c() ? mk().m : (a: f32): f32 => a) calls c, then mk, once each', () => {
    runs(
      `  const ys = xs.map(c() ? mk().m : (a: f32): f32 => a);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [38, 3, 6, 9],
    );
  });

  it('a method that writes its object, read from a call, keeps the sentence of a dropped value', () => {
    bothRefuse(
      program(`  const ys = xs.map(mk().bump);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`),
      'TS8035',
      '"Box.bump" changes its object, and this one is a value that is dropped; keep it in a let ' +
        'and call the method on that.',
    );
  });

  const twoNames =
    '"id(o).m" would hold the object that "id(o)" gives back, which may already have a name, ' +
    'and the function writes an object after that. One object under two names is not supported ' +
    'yet (change 0142, stage 2). Read what you need from the call first, or read the method from ' +
    'the name that holds the object.';

  it('a receiver that may already have a name is refused when an object is written after it', () => {
    bothRefuse(
      program(`  const o = new Box(2.);
  const h = id(o).m;
  o.k = 10.;
  return vec4(f32(log), h(1.), 0., 0.);`),
      'TS8099',
      twoNames,
    );
  });

  it('the refusal of id(o).m leaves o.m alone, in the same function and on its own', () => {
    bothRefuse(
      program(`  const o = new Box(2.);
  const h = id(o).m;
  o.k = 10.;
  const g = o.m;
  const ys = xs.map(id(o).m);
  o.k = 20.;
  return vec4(f32(log), h(1.), g(1.), ys[0]);`),
      'TS8099',
      [twoNames, twoNames],
    );
    runs(
      `  const o = new Box(2.);
  const g = o.m;
  o.k = 10.;
  return vec4(f32(log), g(1.), 0., 0.);`,
      [0, 10, 0, 0],
    );
  });

  it('a receiver read from a call with no write after it is held as a copy: mkw().b.m, id(o).m', () => {
    runs(
      `  const zs = xs.map(mkw().b.m);
  return vec4(f32(log), zs[0], zs[1], zs[2]);`,
      [9, 4, 8, 12],
    );
    runs(
      `  const o = new Box(2.);
  const ys = xs.map(id(o).m);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [1, 2, 4, 6],
    );
  });

  it('a method value made inside a callback is made once for each call of the callback', () => {
    runs(
      `  const ys = xs.map((x: f32): f32 => xs.map(mk().m)[0] + x);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [888, 4, 5, 6],
    );
  });

  it('the WGSL holds the receiver in the value, and calls mk once before the loop', () => {
    const { result } = bothTake(
      program(`  const ys = xs.map(mk().m);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`),
    );
    expect(result.wgsl).toContain(
      '  mk_into(&_seq0);\n  var ys: array<f32, 3> = array_map_go_f(&xs, _fn_f32_f32_(0u, _seq0));',
    );
    expect(result.wgsl).toContain('  out[0] = ((*xs)[0] * callback.c0.k);');
  });

  it('with a write to an object after it, the WGSL holds a new object in a cell', () => {
    const { result } = bothTake(
      program(`  const ys = xs.map(mk().m);
  const o = new Box(1.);
  o.k = 5.;
  return vec4(f32(log), ys[0], ys[1], o.k);`),
    );
    expect(result.eval('fs', UV)).toEqual([8, 3, 6, 5]);
    expect(result.wgsl).toContain('let _seq1 = cell_new_struct_Box(&_seq0);');
    expect(result.wgsl).toContain('cells_struct_Box[callback.c0].k');
  });
});
