import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../../../core/backends/glsl.js';
import { emitModule } from '../../../../core/backends/wgsl.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const TYPES = ['vec4', 'vec4f64'] as const;
type Type = (typeof TYPES)[number];

const program = (type: Type, body: string): string => {
  const lit = (text: string): string =>
    type === 'vec4' ? text : text.replace(/\b\d+\./g, (number) => `f64(${number})`);
  return `"use typeshade";
export function f(i: i32): f32 {
  let n = ${lit(`${type}(1., 2., 3., 4.)`)};
  ${lit(body)}
  return f32(n.x) * 1000. + f32(n.y) * 100. + f32(n.z) * 10. + f32(n.w);
}`;
};

const run = (type: Type, body: string, i = 0): number => {
  const { module } = bothTake(program(type, body)).result;
  const values = [compileModule(module), compileModuleJs(module)].map((cpu) => cpu.fns['f']!(i));
  expect(values[0]).toBe(values[1]);
  return values[0] as number;
};

const texts = (body: string): readonly string[] => {
  const { module } = bothTake(program('vec4', body)).result;
  return [emitModule(module), emitGlslModule(module)];
};

const WRITES: readonly (readonly [body: string, value: number])[] = [
  ['n.yx.y += 1.;', 2234],
  ['n.xy.x = 5.;', 5234],
  ['n.xy[0] = 5.;', 5234],
  ['n.gr.g = 5.;', 5234],
  ['n.wzy.zyx.x = 5.;', 1534],
  ['n.ab[1] *= 3.;', 1294],
  ['n.wx.x++;', 1235],
  ['--n.bgr[2];', 234],
  ['n.zyx.xy = n.xy;', 1214],
  ['n.abgr.rg += n.xy;', 1255],
  ['[n.xy.x, n.gr[0]] = [n.gr[0], n.xy.x];', 2134],
];

describe('a write through a swizzle of a swizzle reaches the lane (issue 3412)', () => {
  for (const type of TYPES)
    it.each(WRITES)(`${type}: %s`, (body, value) => {
      expect(run(type, body)).toBe(value);
    });

  it('writes the lane itself in WGSL and in GLSL', () => {
    for (const text of texts('n.yx.y += 1.;')) expect(text).toContain('n.x += 1.0;');
    for (const text of texts('n.xy[0] = 5.;')) expect(text).toContain('n.x = 5.0;');
  });
});

describe('a write at a run-time index of a swizzle reaches the lane (issue 3412)', () => {
  for (const type of TYPES) {
    it(`${type}: chooses the lane that the swizzle names`, () => {
      expect([0, 1].map((i) => run(type, 'n.wx[i] = 5.;', i))).toEqual([1235, 5234]);
      expect([0, 1, 2, 3].map((i) => run(type, 'n.abgr[i] = 0.;', i))).toEqual([
        1230, 1204, 1034, 234,
      ]);
      expect([0, 1].map((i) => run(type, 'n.wx[i] += 5.;', i))).toEqual([1239, 6234]);
      expect([0, 1].map((i) => run(type, 'n.wx.yx[i]++;', i))).toEqual([2234, 1235]);
    });

    it(`${type}: drops a write past the end of the swizzle`, () => {
      expect([-1, 2, 3, 9].map((i) => run(type, 'n.wx[i] = 5.;', i))).toEqual([
        1234, 1234, 1234, 1234,
      ]);
    });

    it(`${type}: runs the index once`, () => {
      const source = program(type, 'n.wx[next()] += 5.;').replace(
        '\n',
        '\nlet calls = 0;\nfunction next(): i32 { calls += 1; return calls - 1; }\n',
      );
      const { module } = bothTake(
        source.replace('return f32(n', 'return f32(calls) * 1e4 + f32(n'),
      ).result;
      expect(compileModule(module).fns['f']!(0)).toBe(11239);
      expect(compileModuleJs(module).fns['f']!(0)).toBe(11239);
    });
  }

  it('writes one index of the vector in WGSL and in GLSL', () => {
    const [wgsl, glsl] = texts('n.wx[i] = 5.;');
    expect(wgsl).toContain('n[array<u32, 3>(3u, 0u, 4u)[i]] = 5.0;');
    expect(glsl).toContain('n[uint[3](3u, 0u, 4u)[i]] = 5.0;');
  });
});

describe('a target that names one lane twice', () => {
  const twice = (name: string, letter: string): string =>
    `Cannot assign to the swizzle ".${name}" — it names ".${letter}" twice, so two ` +
    `writes would land on one component. Name each component once.`;

  for (const type of TYPES)
    it.each([
      ['n.xx.y = 1.;', 'xx', 'x'],
      ['n.xx[0] = 1.;', 'xx', 'x'],
      ['n.gg[i] = 1.;', 'gg', 'g'],
      ['n.rgb.gg = n.xy;', 'gg', 'g'],
      ['n.xxy.yz = n.xy;', 'xxy', 'x'],
    ])(`${type}: %s is refused with the name that the author wrote`, (body, name, letter) => {
      bothRefuse(program(type, body), 'TS8018', twice(name, letter));
    });

  it('takes a struct field whose name has one letter twice', () => {
    const { module } = bothTake(`"use typeshade";
interface S { xx: vec2 }
export function f(): f32 {
  let s: S = { xx: vec2(1., 2.) };
  s.xx.y = 5.;
  s.xx[0] = 3.;
  return s.xx.x * 10. + s.xx.y;
}`).result;
    expect(compileModule(module).fns['f']!()).toBe(35);
  });

  it('names the swizzle of an update as the author wrote it', () => {
    bothRefuse(
      program('vec4', 'n.rgb.rg++;'),
      'TS8018',
      'Cannot write through the swizzle ".rg" here — only "=" and "op=" write several ' +
        'components. Write each component (e.g. v.x), or the whole vec4.',
    );
  });
});
