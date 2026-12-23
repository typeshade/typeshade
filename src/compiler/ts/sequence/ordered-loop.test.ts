// Verifies: Rule 7.9, Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';

const UNREAD = { allowedWarnings: ['n is written in step', 'gi is written in wi'] };

const program = (body: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
let n: f32 = 0.;
let gi: i32 = 0;
function step(by: f32): f32 { n = n * 10. + by; return by; }
function pure(by: f32): f32 { return by * 2.; }
function wi(v: i32): i32 { gi = gi + v; return gi; }
function maybe(): f32 | undefined { return step(2.); }
@compute([1]) export function k(): void { let s = 0.; ${body} out[0] = s; out[1] = n; out[2] = f32(gi); }
`;

function gives(body: string, want: readonly number[]): { wgsl: string; glsl: string } {
  const { result } = bothTake(program(body), UNREAD);
  for (const make of [compileModule, compileModuleJs]) {
    const cpu = make(result.module);
    const out = [0, 0, 0];
    cpu.setBinding('out', out);
    cpu.dispatch('k', 1);
    expect(out, make.name).toEqual([...want]);
  }
  const loop = (text: string): string => text.slice(text.indexOf('for ('));
  const helper = bothTake(
    program(body)
      .replace('declare const out: storage<array<f32>, "read_write">;\n', '')
      .replace('@compute([1]) export function k(): void', 'export function k(): f32')
      .replace(/ out\[0\] = .*\n/, ' return s + n + f32(gi); }\n'),
    UNREAD,
  );
  return {
    wgsl: loop(result.wgsl!.slice(result.wgsl!.indexOf('fn k('))),
    glsl: loop(helper.result.glsl!.fragment.split('float k()')[1]!),
  };
}

const headerOf = (text: string): string => text.slice(0, text.indexOf('{'));

describe('the update of a for that calls a function that writes', () => {
  it('runs the arm that the condition picks, and no other (#2999)', () => {
    const { wgsl } = gives(
      'for (let i = 0.; i < 3.; i += (i > 5. ? step(1.) : 1.)) { s += 1.; }',
      [3, 0, 0],
    );
    expect(wgsl).not.toContain('select(');
    expect(headerOf(wgsl)).not.toContain('step');
    expect(wgsl).toContain('if ((i > 5.0)) {\n      _seq0 = step_(1.0);\n    } else {');
  });

  it('reads an operand before the call on its right (#2961)', () => {
    const { glsl } = gives(
      'for (let i: i32 = 0; i < 9; i += gi + wi(1) - gi) { s += f32(i) + 1.; }',
      [15, 0, 5],
    );
    expect(glsl).toContain(
      'int _seq0 = gi;\n    int _seq1 = wi(1);\n    i += ((_seq0 + _seq1) - gi);',
    );
  });

  it('keeps the order of two calls, of && and of ||', () => {
    gives('for (let i = 0.; i < 6.; i += step(1.) + step(2.)) { s += i; }', [3, 1212, 0]);
    gives(
      'for (let i = 0.; i < 4.; i += (i > 1. && step(1.) > 0. ? 2. : 1.)) { s += i; }',
      [3, 1, 0],
    );
    gives(
      'for (let i = 0.; i < 4.; i += (i < 2. || step(1.) > 0. ? 1. : 2.)) { s += i; }',
      [6, 11, 0],
    );
  });

  it('runs at each continue, in an if and in a switch, and not after a break or a return', () => {
    const update = 'i += (i > 1 ? wi(1) : 1)';
    gives(
      `for (let i = 0; i < 4; ${update}) { if (i === 1) { continue; } s += f32(i) + 1.; }`,
      [8, 0, 2],
    );
    gives(
      `for (let i = 0; i < 4; ${update}) { switch (i) { case 1: { continue; } case 2: { s += 5.; break; } default: { s += 1.; } } s += 10.; }`,
      [37, 0, 2],
    );
    gives(`for (let i = 0; i < 4; ${update}) { if (i === 2) { break; } s += 1.; }`, [2, 0, 0]);
  });

  it('leaves the continue of an inner loop to the inner loop', () => {
    gives(
      'for (let i = 0; i < 3; i += (i > 0 ? wi(1) : 1)) { for (let j = 0; j < 3; j += (j > 1 ? wi(5) : 1)) { if (j === 1) { continue; } s += 1.; } }',
      [4, 0, 11],
    );
  });

  it('writes the variable that the update steps', () => {
    gives('for (gi = 0; gi < 5; gi += wi(1)) { s += f32(gi); }', [4, 0, 7]);
  });

  it('keeps the header where one statement holds the update', () => {
    const headers: readonly (readonly [string, string])[] = [
      ['i += 1.', 'i += 1.0)'],
      ['i += (i > 5. ? 2. : 1.)', 'i += select(1.0, 2.0, (i > 5.0)))'],
      ['i += pure(1.)', 'i += _licm0)'],
      ['i += (i > 5. ? pure(i) : 1.)', 'i += select(1.0, pure(i), (i > 5.0)))'],
      ['i += step(1.)', 'i += step_(1.0))'],
    ];
    for (const [update, header] of headers) {
      const { result } = bothTake(
        program(`for (let i = 0.; i < 3.; ${update}) { s += i; }`),
        UNREAD,
      );
      const text = result.wgsl!.slice(result.wgsl!.indexOf('fn k('));
      expect(headerOf(text.slice(text.indexOf('for ('))), update).toContain(header);
    }
  });

  it('runs a call once beside a float remainder, which GLSL writes with two reads', () => {
    const { glsl } = gives('for (let i = 0.; i < 9.; i += step(7.) % 4.) { s += i; }', [9, 777, 0]);
    expect(glsl.split('step_(7.0)')).toHaveLength(2);
  });

  it('runs an optional call and its other value in order, at a continue too', () => {
    gives('for (let i = 0.; i < 3.; i += maybe() ?? step(9.)) { s += i; }', [2, 22, 0]);
    gives(
      'for (let i = 0.; i < 5.; i += maybe() ?? 1.) { if (i > 1.) { continue; } s += 1.; }',
      [1, 222, 0],
    );
  });

  it('keeps the order of a condition that writes beside an update that writes', () => {
    gives(
      'for (let i = 0.; step(3.) + i < 7.; i += (i > 1. ? step(1.) : 2.)) { s += 1.; }',
      [3, 331313, 0],
    );
  });

  it('runs the function that gives a called function once, in the update and in the test', () => {
    const made =
      'const mk = (a: f32): (b: f32) => f32 => a > 5. ? (b: f32): f32 => b + a : (b: f32): f32 => b * a;';
    gives(`${made} for (let i = 0.; i < 9.; i += mk(step(6.))(1.)) { s += i; }`, [7, 66, 0]);
    gives(
      `${made} for (let i = 0.; mk(step(1.))(i) < 9.; i += (i > 2. ? mk(step(2.))(4.) : 3.)) { if (i > 2.) { continue; } s += 1.; }`,
      [1, 1121, 0],
    );
  });

  it('names the ?: and the && of the body in a barrier diagnostic, as beside a plain header', () => {
    const source = (update: string, body: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
let c: f32 = 0.;
function w(): f32 { c += 1.; return 1.; }
function sb(): f32 { workgroupBarrier(); c += 1.; return 1.; }
@compute([4]) export function k(@builtin("local_invocation_id") id: vec3u): void {
  let s = 0.;
  for (let i = 0.; i < 3.; ${update}) { if (s > 90.) { continue; } ${body} }
  out[id.x] = s + c;
}
`;
    for (const body of ['s += id.x > 0 ? sb() : 1.;', 'if (id.x > 0 && sb() > 0.) { s += 1.; }']) {
      const [plain, moved] = ['i += 1.', 'i += (i > 5. ? w() : 1.)'].map((u) =>
        bothHalves(source(u, body)),
      );
      expect(plain!.compiler).toHaveLength(1);
      expect(plain!.compiler[0]).toContain(body.includes('?') ? 'in an arm of a ?:' : '&&');
      expect(moved!.compiler).toEqual(plain!.compiler);
      expect(moved!.editor).toEqual(plain!.editor);
    }
  });
});
