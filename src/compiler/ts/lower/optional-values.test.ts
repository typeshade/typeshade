// Verifies: Rule 7.9, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
declare const pick: storage<i32[], "read">;
let n: f32 = 0.;
function note(id: f32): void { n = n * 10. + id; }
function at(id: f32): i32 { note(id); return 1; }
function maybe(id: f32): f32 | undefined { note(id); return undefined; }
class R {
  k: array<f32, 2> = [1., 2.]; o: f32 | undefined = 5.; w: f32 = 3.;
  get seen(): f32 { note(4.); return this.w; }
}
class Q { r: R; rs: array<R, 2>; m: R | undefined; constructor() { this.r = new R(); this.rs = [new R(), new R()]; this.m = undefined; } one(): f32 { return 1.; } }
function op(i: i32): Q | undefined { note(7.); return i === 0 ? new Q() : undefined; }
@compute([1]) export function k(): void { ${body} out[1] = n; }
`;

function gives(body: string, absent: readonly number[], present: readonly number[]): string {
  const { result } = bothTake(program(body));
  for (const make of [compileModule, compileModuleJs]) {
    for (const [i, want] of [
      [1, absent],
      [0, present],
    ] as const) {
      const cpu = make(result.module);
      const out = [0, 0];
      cpu.setBinding('out', out);
      cpu.setBinding('pick', [i]);
      cpu.dispatch('k', 1);
      expect(out, `${make.name} ${i}`).toEqual([...want]);
    }
  }
  return result.wgsl!;
}

describe('what stands after "?." runs only where the receiver is there (#2934)', () => {
  it('an index', () => {
    const wgsl = gives('out[0] = op(pick[0])?.r.k[at(4.)] ?? 9.;', [9, 7], [2, 74]);
    expect(wgsl).toMatch(/if \(_\w+\.present\) \{\n\s+let _seq\d+ = at\(4\.0\);/);
  });

  it('two indexes, a field that is optional, and a "?." behind an index', () => {
    gives('out[0] = op(pick[0])?.rs[at(4.)].k[at(5.)] ?? 9.;', [9, 7], [2, 745]);
    gives('out[0] = op(pick[0])?.rs[at(4.)].o ?? 9.;', [9, 7], [5, 74]);
    gives('out[0] = op(pick[0])?.m?.k[at(4.)] ?? 9.;', [9, 7], [9, 7]);
  });

  it('an index that holds a "??" or a chain of its own', () => {
    gives('out[0] = op(pick[0])?.r.k[i32(maybe(4.) ?? 1.)] ?? 9.;', [9, 7], [2, 74]);
    gives(
      'out[0] = op(pick[0])?.r.k[i32(op(pick[0])?.r.k[at(4.)] ?? 1.) & 1] ?? 9.;',
      [9, 7],
      [1, 774],
    );
  });

  it('a getter that writes', () => {
    gives('out[0] = op(pick[0])?.r.seen ?? 9.;', [9, 7], [3, 74]);
  });

  it('a local receiver, a test for undefined, and the right side of &&', () => {
    gives('const q = op(pick[0]); out[0] = q?.r.k[at(4.)] ?? 9.;', [9, 7], [2, 74]);
    gives('out[0] = op(pick[0])?.r.k[at(4.)] === undefined ? 1. : 2.;', [1, 7], [2, 74]);
    gives(
      'out[0] = at(1.) === 1 && (op(pick[0])?.r.k[at(4.)] ?? 9.) > 3. ? 1. : 2.;',
      [1, 17],
      [2, 174],
    );
  });

  it('keeps the plain form of a chain that calls nothing', () => {
    const wgsl = gives('const q = op(pick[0]); out[0] = q?.r.k[1] ?? 9.;', [9, 7], [2, 7]);
    expect(wgsl.slice(wgsl.indexOf('fn k('))).not.toContain('if (');
  });

  it('refuses a method call after "?."', () => {
    bothRefuse(
      program('out[0] = op(pick[0])?.one() ?? 9.;'),
      'TS8099',
      '"?." before a call tests a function value, and a shader has none. Test the object first, "if (op(pick[0]) !== undefined)", and call it there.',
    );
  });

  it('keeps the value and the flag beside a call that writes nothing, also in a for update', () => {
    const { result } = bothTake(`"use typeshade";
class R { v: f32 = 3.; get twice(): f32 { return this.v * 2.; } }
function mk(x: f32): R | undefined { return x > 2. ? new R() : undefined; }
function id(a: f32 | undefined): f32 { return a ?? 4.; }
export function t(x: f32): f32 {
  let s = 0.; const r = mk(x);
  for (let i = 0.; i < 25.; i += id(r?.twice)) { s += i; }
  return s;
}
`);
    for (const text of [result.wgsl!, result.glsl!.fragment]) {
      expect(text).toMatch(/; i \+= id\(_opt_f32_\(R_get_twice.*?, \w+\.present\)\)\) \{/);
    }
  });

  it('takes a texture sample behind "?.", which cannot stand in a branch on the receiver', () => {
    for (const read of ['m?.fbm', 'm?.k[i32(fbm(uv)) & 1]', 'm?.k[i32(look(uv) ?? 1.) & 1]']) {
      const { result } = bothTake(`"use typeshade";
declare const tex: texture_2d<f32>; declare const smp: sampler;
function fbm(at: vec2): f32 {
  let a = 0.; let p = at;
  for (let i = 0; i < 3; i++) { p = p * 2. + vec2(a); a += textureSample(tex, smp, p).x; }
  return a;
}
function look(at: vec2): f32 | undefined { return fbm(at); }
class M { uv: vec2 = vec2(0., 0.); k: array<f32, 2> = [1., 2.]; get fbm(): f32 { return fbm(this.uv); } }
function mk(p: vec2): M | undefined { if (p.x > .5) { return undefined; } const m = new M(); m.uv = p; return m; }
@fragment export function fs(uv: location<0, vec2>): vec4 { const m = mk(uv); return vec4(${read} ?? 0.); }
`);
      expect(result.wgsl, read).toContain('textureSample');
    }
  });

  it('names the "?." where a derivative behind it reads what the chain writes', () => {
    const entry = (read: string): string => `"use typeshade";
let c: f32 = 0.;
function turn(a: f32): i32 { c += a; return i32(fwidth(c)) & 1; }
function look(a: f32): f32 | undefined { c += a; return fwidth(c); }
class M { k: array<f32, 2> = [1., 2.]; }
function mk(p: vec2): M | undefined { return p.x > .5 ? undefined : new M(); }
@fragment export function fs(uv: location<0, vec2>): vec4 { const m = mk(uv); return vec4((${read} ?? 0.) + c); }
`;
    for (const read of ['m?.k[turn(uv.y)]', 'm?.k[i32(look(uv.y) ?? 1.) & 1]']) {
      bothRefuse(
        entry(read),
        'TS8052',
        'fwidth() is reached behind a ?. whose receiver depends on "uv" (a fragment input at ' +
          "@location(0)), which WGSL's derivative_uniformity rule refuses: it differences " +
          'neighbouring invocations, and one that did not run has no value to difference against. ' +
          'The compiler could not compute it before the ?.: its operand reads "c", which the ' +
          'branch writes. Compute the value it differences before the ?., call fwidth() there, ' +
          'and use the result inside.',
      );
    }
  });
});
