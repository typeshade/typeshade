// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { bothTake } from '../testing/both-halves.js';
import { collectLocals } from './passes/opt/expr-utils.js';
import { buildGlCompute } from './passes/gl-compute.js';
import { DF64_INTEGER_LEAVES } from './fp64/df64-int.js';
import { DF64_SCALARS } from './fp64/df64-lib.js';
import { CAS_RESULT_STRUCTS } from './ir/index.js';
import { glslOverrideNames, pinOverrides } from './gl-overrides.js';
import { compileModule } from './oracle.js';
import { reflect } from './reflect.js';
import { glslCannotSpell } from './reserved-words.js';
import { rewritesGlslAsMacro } from './override-macro-names.js';

const PLAIN = 'strength';

const fragment = (name: string, uses: readonly string[], declarations = ''): string =>
  `"use typeshade";
const ${name}: override<f32> = 1.;
${declarations}
@fragment export function fs(pos: builtin<"position">): vec4f {
  let acc = ${name};
  ${uses.map((use) => `acc += ${use};`).join('\n  ')}
  return vec4f(acc);
}
`;

const I = 'i32(pos.x)';
const U = 'u32(pos.x)';
const IV = 'vec3i(pos.xyz)';
const UV = 'vec3u(pos.xyz)';

const BIT_USES = [
  'countOneBits',
  'reverseBits',
  'firstLeadingBit',
  'firstTrailingBit',
  'countLeadingZeros',
  'countTrailingZeros',
].flatMap((f) => [
  `f32(${f}(${U}))`,
  `f32(${f}(${I}))`,
  `f32(${f}(${UV}).y)`,
  `f32(${f}(${IV}).y)`,
]);

const FRAGMENTS: Readonly<Record<string, (name: string) => string>> = {
  'the bit helpers': (n) =>
    fragment(n, [
      ...BIT_USES,
      `f32(extractBits(${U}, 1, 2))`,
      `f32(insertBits(${U}, ${U}, 1, 2))`,
      `f32(dot(${IV}, ${IV}))`,
    ]),
  'the integer helpers': (n) =>
    fragment(n, [
      ...[I, U].flatMap((a) => [`f32(${a} / ${a})`, `f32(${a} % ${a})`]),
      ...[IV, UV].flatMap((a) => [`f32((${a} / ${a}).x)`, `f32((${a} % ${a}).z)`]),
    ]),
  'the bit-format helpers': (n) =>
    fragment(n, [
      'f32(pack4x8unorm(pos))',
      'f32(pack4x8snorm(pos))',
      `unpack4x8unorm(${U}).x`,
      `unpack4x8snorm(${U}).w`,
      `ldexp(pos.x, ${I})`,
      'quantizeToF16(pos.xyz).y',
    ]),
  'component accesses': (n) =>
    fragment(n, [
      'pos.r',
      'length(pos.rgb)',
      'length(pos.xyzw)',
      'length(pos.yx)',
      'length(pos.ba)',
    ]),
  'an optional value': (n) =>
    fragment(
      n,
      ['(f(pos.x) ?? 2.)'],
      'function f(q: f32): f32 | undefined { if (q > 3.) { return q; } return undefined; }',
    ),
  'the f64 helpers': (n) =>
    fragment(
      n,
      ['f32(sqrt(f64(pos.x)) / f64(pos.y))', 'f32((cam.eye * cam.eye).x)', 'f32(sin(f64(pos.x)))'],
      `interface M { eye: vec3<f64>; }
declare const cam: uniform<M>;`,
    ),
  'a storage read': (n) =>
    fragment(
      n,
      [`data[${U}]`, `f32(ints[${U}])`],
      `declare const data: storage<array<f32>>;
declare const ints: storage<array<i32>>;`,
    ),
};

const kernel = (name: string): string => `"use typeshade";
declare const hist: storage<array<atomic<u32>>, "read_write">;
declare const res: storage<array<f32>, "read_write">;
const ${name}: override<f32> = 0.5;
@compute([8]) export function main(gid: builtin<"global_invocation_id">): void {
  const old = atomicAdd(hist[gid.x % 4], 1);
  res[gid.x] += ${name} * f32(old);
}
`;

const wordsOf = (glsl: string): string[] =>
  glsl.replace(/^#(?:version.*|\w+)/gmu, '').match(/\b[A-Za-z_]\w*/gu) ?? [];
const FAMILY = /^(?:df64_|_v[1-9]|pos$)/u;
const countOf = (glsl: string, name: string): number =>
  wordsOf(glsl).filter((word) => word === name).length;

const macroOf = (glsl: string): string => /^#define (\w+)/mu.exec(glsl)![1]!;

const fragmentText = (source: string): string | undefined => {
  const result = compile(source);
  return result.diagnostics.length > 0 ? undefined : result.glsl?.fragment;
};

const kernelText = (source: string): string | undefined => {
  const result = compile(source);
  return result.diagnostics.length > 0 ? undefined : buildGlCompute(result.module, 'main').vertex;
};

const rewritten = (
  source: (name: string) => string,
  emit: (source: string) => string | undefined,
): string[] => {
  const plain = emit(source(PLAIN))!;
  const reads = countOf(plain, PLAIN);
  expect(reads).toBeGreaterThan(2);
  return [...new Set(wordsOf(plain))].filter((name) => {
    const glsl =
      name === PLAIN || FAMILY.test(name) || glslCannotSpell(name) ? undefined : emit(source(name));
    return glsl !== undefined && countOf(glsl, macroOf(glsl)) !== reads;
  });
};

describe('the #define of an override rewrites nothing but the reads of the override (#3192)', () => {
  it.each(Object.keys(FRAGMENTS))('beside %s', (what) => {
    expect(rewritten(FRAGMENTS[what]!, fragmentText)).toEqual([]);
  });

  it('beside the compute emulation', () => {
    expect(rewritten(kernel, kernelText)).toEqual([]);
  });

  it('covers each parameter and local of the f64 library', () => {
    const names = new Set<string>();
    for (const f of [...DF64_SCALARS.values(), ...DF64_INTEGER_LEAVES.values()]) {
      names.add(f.name);
      for (const p of f.params) names.add(p.name);
      collectLocals(f.body, names);
    }
    names.delete('half');
    expect(names.size).toBeGreaterThan(40);
    expect([...names].filter((name) => !rewritesGlslAsMacro(name))).toEqual([]);
  });

  it('covers the fields of the structs that the compiler declares', () => {
    const fields = Object.values(CAS_RESULT_STRUCTS).flatMap((s) => s.fields.map((f) => f.name));
    expect(fields.length).toBeGreaterThan(1);
    expect(['tag', 'm0', 'm12', ...fields].filter((name) => !rewritesGlslAsMacro(name))).toEqual(
      [],
    );
  });
});

describe('the host sets such an override by the name that the author wrote (#3192)', () => {
  it.each([
    ['x', 'p.x'],
    ['xy', 'length(p.xy)'],
    ['a', 'f32(i32(p.x) / i32(p.y))'],
  ])('%s beside %s', (name, use) => {
    const { result } = bothTake(`"use typeshade";
const ${name}: override<f32> = 0.5;
export function twice(): f32 { return ${name} * 2.; }
@fragment export function fs(p: builtin<"position">): vec4f { return vec4f(${use}, ${name}, 0, 1); }
`);
    const names = glslOverrideNames(reflect(result.module));
    expect(names).toEqual({ [name]: `${name}_` });
    expect(result.wgsl).toContain(`override ${name}: f32`);
    expect(compileModule(result.module).fns['twice']!()).toBe(1);
    const pinned = pinOverrides(result.glsl!.fragment, { [name]: 3 }, names);
    expect(pinned).toContain(`#define ${name}_ 3.0\n`);
  });

  it('an entry parameter of the same name keeps its name', () => {
    const { result } = bothTake(`"use typeshade";
const pos: override<f32> = 0.5;
export function twice(): f32 { return pos * 2.; }
@fragment export function fs(pos: builtin<"position">): vec4f { return pos * twice(); }
`);
    expect(macroOf(result.glsl!.fragment)).toBe('pos_');
    expect(result.glsl!.fragment).toContain('vec4 pos = gl_FragCoord;');
  });

  it.each(['strength', 'GAIN', '_gain', 'N', 'xr', 'high'])('%s keeps its name', (name) => {
    expect(macroOf(fragmentText(fragment(name, ['pos.x']))!)).toBe(name);
  });
});
