// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { glslOverrideNames, pinOverrides } from '../../gl-overrides.js';
import { f32T, fn, module, overrideConst } from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { buildGlCompute } from '../../passes/gl-compute.js';
import { reflect } from '../../reflect.js';
import { emitGlslFragment, emitGlslModule } from '../glsl.js';

const fragment = (name: string, use: string, declarations: string): string => `"use typeshade";
const ${name}: override<f32> = 0.5;
${declarations}
export function twice(): f32 { return ${name} * 2.; }
@fragment export function fs(pos: builtin<"position">): vec4f {
  return vec4f(${use}, ${name}, 0, 1);
}
`;

const kernel = (name: string): string => `"use typeshade";
declare const res: storage<array<f32>, "read_write">;
const ${name}: override<f32> = 0.5;
@compute([8]) export function main(gid: builtin<"global_invocation_id">): void {
  res[gid.x] += ${name};
}
`;

const block = (name: string, constant: string): string =>
  `#ifndef ${name}
#define ${name} 0.5
#endif
const highp float ${constant} = ${name};
#undef ${name}
`;

const activeMacros = (glsl: string): string[] => {
  const active = new Set<string>();
  const seen: string[] = [];
  for (const line of glsl.split('\n')) {
    const [, directive, name] = /^#(define|undef) (\w+)/u.exec(line) ?? [];
    if (directive === 'define') active.add(name!);
    else if (directive === 'undef') active.delete(name!);
    else if (!line.startsWith('#') && !line.startsWith('const highp float ov_'))
      seen.push(...active);
  }
  return seen;
};

const CASES: readonly (readonly [name: string, use: string, declarations: string])[] = [
  ['x', 'pos.x', ''],
  ['xy', 'length(pos.xy)', ''],
  ['a', 'f32(i32(pos.x) / i32(pos.y))', ''],
  ['s', 'f32(firstLeadingBit(u32(pos.x)))', ''],
  ['hi', 'f32(sqrt(f64(pos.x)))', ''],
  ['df64_gain', 'f32(sqrt(f64(pos.x)))', ''],
  ['location', 'pos.y', ''],
  [
    'c0',
    'f32((cam.m * cam.v).x)',
    'interface M { m: mat3x3<f64>; v: vec3<f64>; }\ndeclare const cam: uniform<M>;',
  ],
  [
    'isNull',
    '(g(pos.x) === null ? 1. : 0.)',
    'function g(q: f32): f32 | null | undefined { if (q > 3.) { return q; } if (q > 2.) { return null; } return undefined; }',
  ],
];

describe('the #define of an override ends before any other text (#3192)', () => {
  it.each(CASES)('%s beside %s', (name, use, declarations) => {
    const { result } = bothTake(fragment(name, use, declarations));
    const glsl = result.glsl!.fragment;
    expect(glsl).toContain(block(name, `ov_${name}_`));
    expect(activeMacros(glsl)).toEqual([]);
    expect(result.wgsl).toContain(`override ${name}: f32`);
    expect(compileModule(result.module).fns['twice']!()).toBe(1);
  });

  it('an entry parameter of the same name keeps its name', () => {
    const { result } = bothTake(`"use typeshade";
const pos: override<f32> = 0.5;
export function twice(): f32 { return pos * 2.; }
@fragment export function fs(pos: builtin<"position">): vec4f { return pos * twice(); }
`);
    expect(result.glsl!.fragment).toContain('vec4 pos = gl_FragCoord;');
    expect(activeMacros(result.glsl!.fragment)).toEqual([]);
  });

  it('two overrides, a pinned value and each scalar type', () => {
    const { result } = bothTake(`"use typeshade";
const x: override<bool> = true;
const y: override<i32> = 2;
const z: override<u32> = 3;
@fragment export function fs(pos: builtin<"position">): vec4f {
  return x ? vec4f(pos.x, f32(y), f32(z), 1) : pos;
}
`);
    const glsl = emitGlslModule(result.module, 'fragment', { overrideValues: { y: 7 } });
    expect(glsl).toContain('const bool ov_x_ = x;\n#undef x\n');
    expect(glsl).toContain('#define y 7\nconst highp int ov_y_ = y;\n#undef y\n');
    expect(glsl).toContain('#define z 3u\n#endif\nconst highp uint ov_z_ = z;\n#undef z\n');
  });

  it('the constant avoids each name of the module', () => {
    const { result } = bothTake(`"use typeshade";
const x: override<f32> = 0.5;
const _x: override<f32> = 0.25;
let ov_x_: f32 = 2.;
@fragment export function fs(pos: builtin<"position">): vec4f { ov_x_ += pos.y; return vec4f(ov_x_ + x + _x); }
`);
    const constants = [...result.glsl!.fragment.matchAll(/^const highp float (\w+) = (\w+);/gmu)];
    expect(constants.map((m) => [m[2], m[1]])).toEqual([
      ['x', 'ov_x_1'],
      ['_x', 'ov_x_2'],
    ]);
  });
});

describe('the constant avoids the block that the compiler writes for a uniform (#3192)', () => {
  it('of a struct', () => {
    const { result } = bothTake(`"use typeshade";
const x_block: override<f32> = .5;
interface M { q: vec4f; }
declare const ov_x: uniform<M>;
@fragment export function fs(pos: builtin<"position">): vec4f { return ov_x.q * x_block; }
`);
    const glsl = result.glsl!.fragment;
    expect(glsl).toContain('uniform ov_x_block_ {');
    expect(glsl).toContain('const highp float ov_x_block_1 = x_block;');
  });
});

describe('the host sets an override by the name that the program defines (#3192)', () => {
  it.each(['x', 'a', 'df64_gain', 'DF64_ON', '_fp64_mode', 'lens', 'gain'])(
    '%s on the compute tier of WebGL2',
    (name) => {
      const { result } = bothTake(kernel(name));
      const names = glslOverrideNames(reflect(result.module));
      expect(names).toEqual({});
      const { vertex } = buildGlCompute(result.module, 'main');
      expect(vertex).toContain(block(name, `ov_${name}_`.replace('__', '_')));
      expect(activeMacros(vertex)).toEqual([]);
      const pinned = pinOverrides(vertex, { [name]: 3 }, names);
      expect(pinned.split('\n')[1]).toBe(`#define ${name} 3.0`);
    },
  );
});

describe('an override named like a word of the preprocessor takes a fresh GLSL spelling (#3192)', () => {
  it.each(['defined', 'GL_ES', 'GL_mode', 'GL_EXT_color_buffer_float'])('%s', (name) => {
    const spelled = `ts_${name}_`;
    const { result } = bothTake(fragment(name, 'pos.x', ''));
    expect(glslOverrideNames(reflect(result.module))).toEqual({ [name]: spelled });
    expect(result.glsl!.fragment).toContain(block(spelled, `ov_${spelled}`));
    expect(result.wgsl).toContain(`override ${name}: f32`);
    const compute = bothTake(kernel(name)).result.module;
    expect(buildGlCompute(compute, 'main').vertex).toContain(block(spelled, `ov_${spelled}`));
  });
});

describe('a function with raw text may read the macro', () => {
  it('so the macro stays', () => {
    const gain = overrideConst('gain', f32T, 0.5);
    const f = fn('f', {}, f32T, (_, b) => {
      b.raw({ wgsl: 'let r = gain;', glsl: 'float r = gain;' });
      return gain.node;
    });
    const glsl = emitGlslModule(module({ overrides: [gain.decl], funcs: [f] }));
    expect(glsl).toContain('#define gain 0.5\n#endif\n');
    expect(glsl).not.toContain('#undef');
  });
});

describe('a fragment for a host keeps the macro, so that several share one override', () => {
  const helper = (name: string): string => `"use typeshade";
const gain: override<f32> = 0.5;
export function ${name}(v: f32): f32 { return v * gain; }
`;
  const define = '#ifndef gain\n#define gain 0.5\n#endif\n';
  it.each(['one', 'two'])('%s', (name) => {
    const { result } = bothTake(helper(name));
    for (const text of [result.glsl!.library!, emitGlslFragment(result.module).source]) {
      expect(text).toContain(define);
      expect(text).toContain('(v * gain)');
      expect(text).not.toContain('#undef');
      expect(text).not.toContain('ov_gain_');
    }
  });
});
