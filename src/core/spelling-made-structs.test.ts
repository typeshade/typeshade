// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { emitGlslStages } from './backends/glsl.js';
import type { ModuleDecl } from './ir/index.js';
import { f32T, structT } from './ir/types.js';
import { glslSourcesOf } from './manifest/glsl-entries.js';
import { buildGlCompute } from './passes/gl-compute.js';
import { reflect } from './reflect.js';
import { takenMadeStructs } from './spelling-made-structs.js';

const WORK = `function work(s: f32): f32 {
  const v = vec2f64(f64(s), f64(2.));
  const m = mat2x2<f64>(v.x, v.y, f64(1.), f64(3.));
  const p = m * m;
  return f32(p[0].x + v.y);
}`;

const kernel = (decl: string, read: string, inMain = ''): string => `"use typeshade";
${decl}
declare const dst: storage<array<f32>, "read_write">;
${WORK}
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  ${inMain}
  dst[gid.x] = work(f32(gid.x)) + ${read};
}
`;

const SHAPES: Record<string, (name: string) => string> = {
  constant: (n) => kernel(`const ${n}: f32 = 2.;`, n),
  'module variable': (n) => kernel(`let ${n}: f32;`, n),
  function: (n) => kernel(`function ${n}(): f32 { return 2.; }`, `${n}()`),
  uniform: (n) => kernel(`declare const ${n}: uniform<f32>;`, n),
  storage: (n) => kernel(`declare const ${n}: storage<array<f32>>;`, `${n}[0]`),
  override: (n) => kernel(`const ${n}: override<f32> = 2.;`, n),
  local: (n) => kernel('', n, `let ${n}: f32 = f32(gid.x);`),
};

const declaredOnce = (text: string): void => {
  const names = [
    ...text.matchAll(/^(?:struct|fn|const|override|var(?:<[^>]*>)?|uniform \w+) +(\w+)/gm),
    ...text.matchAll(/^@\S.*? var(?:<[^>]*>)? (\w+)/gm),
  ].map((m) => m[1]!);
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
};

const structsOf = (text: string): string[] =>
  [...text.matchAll(/^struct (DF64\w+)/gm)].map((m) => m[1]!);

describe('a struct of the f64 lowering gives way to a name of the author (#3377)', () => {
  for (const [shape, write] of Object.entries(SHAPES)) {
    it.each(['DF64Vec2', 'DF64Mat2'])(`a ${shape} named %s keeps its name`, (name) => {
      const { result } = bothTake(write(name));
      const { module } = result;
      const glsl = buildGlCompute(module, 'main').vertex;
      expect(structsOf(result.wgsl!)).toContain(`${name}_`);
      expect(structsOf(result.wgsl!)).not.toContain(name);
      declaredOnce(result.wgsl!);
      declaredOnce(glsl);
      const bound = reflect(module).bindGroups.flatMap((g) => g.entries.map((e) => e.name));
      expect(bound.includes(name)).toBe(shape === 'uniform' || shape === 'storage');
    });
  }

  it('takes the next free spelling where the author has the first', () => {
    const { result } = bothTake(
      kernel('const DF64Mat2: f32 = 2.; const DF64Mat2_: f32 = 3.;', 'DF64Mat2 + DF64Mat2_'),
    );
    expect(structsOf(result.wgsl!)).toEqual(['DF64Vec2', 'DF64Mat2_1']);
  });

  it('keeps each name of its own where no name of the author takes it', () => {
    const { result } = bothTake(kernel('const gain: f32 = 2.;', 'gain'));
    expect(structsOf(result.wgsl!)).toEqual(['DF64Vec2', 'DF64Mat2']);
  });

  it('gives one struct name to both stages when one stage alone holds the name', () => {
    const { result } = bothTake(`"use typeshade";
declare const k: uniform<mat2x2<f64>>;
interface Out { position: builtin<"position">; x: location<0, f32> }
@vertex export function vs(): Out {
  const DF64Mat2: f32 = 1.;
  return { position: vec4(f32(k[0].x) + DF64Mat2), x: 1. };
}
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(f32(k[0].x) + x); }
`);
    const { entries } = glslSourcesOf(result.module, undefined, true);
    const texts = [
      ...Object.values(emitGlslStages(result.module, {})),
      ...['vs', 'fs'].map((n) => entries.get(n)!.shipped as string),
    ];
    for (const text of texts) {
      expect(structsOf(text)).toContain('DF64Mat2_');
      expect(structsOf(text)).not.toContain('DF64Mat2');
    }
  });
});

describe('each place that can hold a name of the author (#3377)', () => {
  it.each([3, 4])('gives way for the vector and the matrix of size %i', (n) => {
    const { result } = bothTake(`"use typeshade";
const DF64Vec${n}: f32 = 2.;
const DF64Mat${n}: f32 = 3.;
declare const k: uniform<mat${n}x${n}<f64>>;
declare const dst: storage<array<f32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  const p = k * k;
  dst[gid.x] = f32(p[0].x) + DF64Vec${n} + DF64Mat${n};
}
`);
    expect(structsOf(result.wgsl!)).toEqual(
      expect.arrayContaining([`DF64Vec${n}_`, `DF64Mat${n}_`]),
    );
    declaredOnce(result.wgsl!);
  });

  it.each([
    [
      'a parameter of a helper',
      kernel(
        'function add(DF64Mat2: f32): f32 { let t = 0.; for (let i = 0.; i < DF64Mat2; i++) { t += work(i); } return t; }',
        'add(2.)',
      ),
    ],
    ['a parameter of an entry', kernel('', 'f32(DF64Mat2.x)').replaceAll('gid', 'DF64Mat2')],
    [
      'a field of the interface of an entry',
      `"use typeshade";
declare const k: uniform<mat2x2<f64>>;
interface In { DF64Mat2: location<0, f32> }
@fragment export function fs(v: In): vec4 { return vec4(f32(k[0].x) + v.DF64Mat2); }
`,
    ],
  ])('gives way to %s', (_place, source) => {
    const { result } = bothTake(source);
    expect(structsOf(result.wgsl!)).toContain('DF64Mat2_');
    expect(structsOf(result.wgsl!)).not.toContain('DF64Mat2');
  });

  it('reads the fields of a struct that a binding spreads into loose uniforms', () => {
    const loose: ModuleDecl = {
      structs: [{ name: 'U', fields: [{ name: 'DF64Mat2', type: f32T }] }],
      bindings: [
        { group: 0, binding: 0, name: 'u', space: 'uniform', type: structT('U'), glsl: 'loose' },
      ],
      consts: [],
      funcs: [],
    };
    expect(takenMadeStructs(loose)).toEqual(['DF64Mat2']);
  });
});

describe('the padded element of a uniform array gives way to a name of the author (#3377)', () => {
  const program = (decl: string, read: string): string => `"use typeshade";
${decl}
interface U { a: array<f32, 4> }
declare const u: uniform<U>;
declare const dst: storage<array<f32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  dst[gid.x] = u.a[gid.x] + ${read};
}
`;

  it.each([
    ['a constant', 'const _Pad16_f32: f32 = 2.;', '_Pad16_f32'],
    [
      'a function',
      'function _Pad16_f32(x: f32): f32 { let t = 0.; for (let i = 0.; i < x; i++) { t += i; } return t; }',
      '_Pad16_f32(3.)',
    ],
    ['a binding', 'declare const _Pad16_f32: uniform<f32>;', '_Pad16_f32'],
  ])('%s keeps its name', (_shape, decl, read) => {
    const wgsl = bothTake(program(decl, read)).result.wgsl!;
    expect(wgsl).toMatch(/^struct _Pad16_f32_ \{/m);
    expect(wgsl).toContain('array<_Pad16_f32_, 4>');
    declaredOnce(wgsl);
  });
});
