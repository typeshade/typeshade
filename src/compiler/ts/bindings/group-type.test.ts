// Verifies: Rule 1.8, Rule 6.1, Rule 6.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compile } from '../compile.js';
import { reflect } from '../../../core/reflect.js';

const USE = '"use typeshade"\n';
const STRUCTS = 'class Frame { t: f32 = 0. }\nclass Obj { m: mat4x4 }\n';
const USER = `@compute([1]) export function main() { let a = frame.t; let b = obj.m; }\n`;

const program = (decls: string, body = USER): string => `${USE}${STRUCTS}${decls}\n${body}`;

const REFUSAL =
  'group<G, T> takes a whole number from 0 and a binding type. Write "declare const obj: group<1, uniform<Obj>>".';
const FRAME_ONLY = '@compute([1]) export function main() { let a = frame.t; }';
const GRAPHICS = `@vertex export function vs(): builtin<"position"> { return vec4(frame.t) }
@fragment export function fs(): location<0, vec4> { return obj.m[0] }`;

describe('group<G, T> (change 0190)', () => {
  it('puts a binding in its group, and the GLSL carries no group', () => {
    const source = program(
      'declare const frame: uniform<Frame>;\ndeclare const obj: group<1, uniform<Obj>>;',
      GRAPHICS,
    );
    const { result } = bothTake(source);
    expect(result.wgsl).toContain('@group(0) @binding(0) var<uniform> frame');
    expect(result.wgsl).toContain('@group(1) @binding(0) var<uniform> obj');
    expect(result.glsl?.vertex).not.toContain('group');
    expect(result.glsl?.fragment).not.toContain('group');
    expect(result.glsl?.fragment).toContain('obj');
  });

  it('counts a slot within its group: groups 0, 1, 0 take slots 0, 0, 1', () => {
    const source = program(
      'declare const frame: uniform<Frame>;\ndeclare const obj: group<1, uniform<Obj>>;\ndeclare const more: uniform<Frame>;',
      `@compute([1]) export function main() { let a = frame.t; let b = obj.m; let c = more.t; }`,
    );
    const wgsl = bothTake(source).result.wgsl!;
    expect(wgsl).toContain('@group(0) @binding(0) var<uniform> frame');
    expect(wgsl).toContain('@group(1) @binding(0) var<uniform> obj');
    expect(wgsl).toContain('@group(0) @binding(1) var<uniform> more');
  });

  it('shows the group on hover', () => {
    const source = program(
      'declare const frame: uniform<Frame>;\ndeclare const obj: group<1, uniform<Obj>>;',
    );
    expect(bothHalves(source).hover('obj: group')).toContain('@group(1) @binding(0)');
  });

  it('refuses a group that is not a whole-number literal', () => {
    for (const written of ['group<-1, uniform<Obj>>', 'group<1.5, uniform<Obj>>']) {
      bothRefuse(
        program(`declare const frame: uniform<Frame>;\ndeclare const obj: ${written};`, FRAME_ONLY),
        'TS8028',
        REFUSAL,
      );
    }
    for (const written of ['group<N, uniform<Obj>>', 'group<uniform<Obj>>']) {
      const halves = bothHalves(
        program(
          `const N = 1;\ndeclare const frame: uniform<Frame>;\ndeclare const obj: ${written};`,
        ),
      );
      expect(halves.compiler).toEqual([`typeshade TS8028: ${REFUSAL}`]);
      expect(halves.editor).toContain(`typeshade TS8028: ${REFUSAL}`);
    }
  });

  it('refuses a group of a type that is no binding', () => {
    bothRefuse(
      program(
        'declare const frame: uniform<Frame>;\ndeclare const obj: group<1, f32>;',
        FRAME_ONLY,
      ),
      'TS8099',
      'declare "obj" must be uniform<T>, storage<T>, a texture, a sampler, override<T> or extern<T>.',
    );
  });

  it('refuses group on a local, an override and a second group', () => {
    bothRefuse(
      program(
        'declare const frame: uniform<Frame>;',
        '@compute([1]) export function main() { let x: group<1, f32> = 1.; }',
      ),
      'TS8002',
      'group<G, T> marks a binding of a declare statement. It is not a type of a local variable, a parameter or a field.',
    );
    bothRefuse(
      program(
        'declare const frame: uniform<Frame>;\ndeclare const k: group<1, override<f32>>;',
        FRAME_ONLY,
      ),
      'TS8002',
      'group<G, T> does not mark an override. An override has no bind group.',
    );
    bothRefuse(
      program(
        'declare const frame: uniform<Frame>;\ndeclare const obj: group<1, group<2, uniform<Obj>>>;',
        FRAME_ONLY,
      ),
      'TS8002',
      '"obj" is marked with group<…> twice.',
    );
  });

  it('reflect() reports the group and the slot of each binding', () => {
    const source = program(
      'declare const frame: uniform<Frame>;\ndeclare const obj: group<1, uniform<Obj>>;',
      GRAPHICS,
    );
    const { module } = compile(source);
    const entries = reflect(module!).bindGroups.flatMap((g) => g.entries);
    expect(entries.map((e) => [e.name, e.group, e.binding])).toEqual([
      ['frame', 0, 0],
      ['obj', 1, 0],
    ]);
  });

  it('puts the console buffer at slot 0 of group 0 when the module has no group-0 binding', () => {
    const source = `${USE}class Obj { m: mat4x4 }
declare const obj: group<1, uniform<Obj>>;
@compute([1]) export function main() { console.log(obj.m[0].x); }`;
    const { wgsl } = compile(source, { console: 'gpu' });
    expect(wgsl).toContain('@group(0) @binding(0) var<storage, read_write> _console');
    expect(wgsl).toContain('@group(1) @binding(0) var<uniform> obj');
  });
});
