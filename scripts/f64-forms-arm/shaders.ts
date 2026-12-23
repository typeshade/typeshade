// The shaders that run the operations of the emulated double: the emitted text of each operation,
// and around it an entry that reads the words of its arguments and stores the words of its result.

import { emitGlslModule } from '../../src/core/backends/glsl.js';
import { emitModule } from '../../src/core/backends/wgsl.js';
import type { ShaderType } from '../../src/core/ir/index.js';
import type { Fp64Flavor } from '../../src/core/passes/fp64-lower.js';
import { mapType } from '../../src/core/passes/fp64-lower/mapping.js';
import type { F64Form } from '../../src/core/testing/f64-forms/form.js';
import { moduleOf } from '../../src/core/testing/f64-forms/parity.js';
import { SAMPLES, type Case } from './cases.js';
import { lanesOf, upTo, type Scalar } from './lanes.js';
import type { WebglJob, WebgpuJob } from './page.js';

/** The bindings of the storage arrays, past those that an emitted module can hold here. */
const [ARGS, RESULTS] = [10, 11];

interface Target {
  readonly typeName: (t: ShaderType) => string;
  readonly read: Readonly<Record<Scalar, (word: string) => string>>;
  readonly write: Readonly<Record<Scalar, (lane: string) => string>>;
}

const structName = (t: ShaderType): string | undefined =>
  t.kind === 'struct' ? t.name : undefined;

const WGSL: Target = {
  typeName: (t) =>
    structName(t) ??
    (t.kind === 'vec'
      ? `vec${String(t.n)}<${t.elem}>`
      : t.kind === 'mat'
        ? `mat${String(t.cols)}x${String(t.rows)}<f32>`
        : (t as { readonly scalar: string }).scalar),
  read: {
    f32: (w) => `bitcast<f32>(${w})`,
    i32: (w) => `bitcast<i32>(${w})`,
    u32: (w) => w,
    bool: (w) => `(${w} != 0u)`,
  },
  write: {
    f32: (x) => `bitcast<u32>(${x})`,
    i32: (x) => `bitcast<u32>(${x})`,
    u32: (x) => x,
    bool: (x) => `select(0u, 1u, ${x})`,
  },
};

const GLSL_SCALAR = { f32: 'float', i32: 'int', u32: 'uint', bool: 'bool' } as const;
const GLSL_VECTOR = { f32: 'vec', i32: 'ivec', u32: 'uvec', bool: 'bvec' } as const;
const GLSL: Target = {
  typeName: (t) =>
    structName(t) ??
    (t.kind === 'vec'
      ? `${GLSL_VECTOR[t.elem]}${String(t.n)}`
      : t.kind === 'mat'
        ? `mat${String(t.cols)}x${String(t.rows)}`
        : GLSL_SCALAR[(t as { readonly scalar: Scalar }).scalar]),
  read: {
    f32: (w) => `uintBitsToFloat(${w})`,
    i32: (w) => `int(${w})`,
    u32: (w) => w,
    bool: (w) => `(${w} != 0u)`,
  },
  write: {
    f32: (x) => `floatBitsToUint(${x})`,
    i32: (x) => `uint(${x})`,
    u32: (x) => x,
    bool: (x) => `(${x} ? 1u : 0u)`,
  },
};

/** The statements that call `form` with the words `word(k)` as its arguments. */
function callOf(
  form: F64Form,
  target: Target,
  declared: (type: string, name: string, value?: string) => string,
  word: (k: number) => string,
): { readonly text: string; readonly words: readonly string[] } {
  let k = 0;
  const lines = form.params.flatMap((t, i) => [
    declared(target.typeName(mapType(t)), `a${String(i)}`),
    ...lanesOf(t).map(
      ({ path, scalar }) => `a${String(i)}${path} = ${target.read[scalar](word(k++))};`,
    ),
  ]);
  const call = `${form.name}(${form.params.map((_, i) => `a${String(i)}`).join(', ')})`;
  lines.push(declared(target.typeName(mapType(form.ret)), 'r', call));
  return {
    text: lines.join('\n  '),
    words: lanesOf(form.ret).map(({ path, scalar }) => target.write[scalar](`r${path}`)),
  };
}

export function webgpuJob(cases: readonly Case[], fp64Flavor: Fp64Flavor, texel = 1): WebgpuJob {
  const text = emitModule(moduleOf(cases.map((c) => c.form)), { fp64Flavor });
  const guard = /@group\(0\) @binding\((\d+)\) var _fp64\b/.exec(text)?.[1];
  let [taken, given] = [0, 0];
  const blocks = cases.map((c) => {
    const [from, to] = [taken, given];
    taken += c.taken * SAMPLES;
    given += c.given * SAMPLES;
    const { text: call, words } = callOf(
      c.form,
      WGSL,
      (type, name, value) =>
        value === undefined ? `var ${name}: ${type};` : `let ${name}: ${type} = ${value};`,
      (k) => `args[${String(from + k)}u + i * ${String(c.taken)}u]`,
    );
    const stores = words.map(
      (w, k) => `results[${String(to + k)}u + i * ${String(c.given)}u] = ${w};`,
    );
    return `  {\n  ${call}\n  ${stores.join('\n  ')}\n  }`;
  });
  return {
    code: `${text}
@group(0) @binding(${ARGS}) var<storage, read> args: array<u32>;
@group(0) @binding(${RESULTS}) var<storage, read_write> results: array<u32>;
@compute @workgroup_size(1) fn run_forms(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
${guard === undefined ? '' : '  _ = textureLoad(_fp64, vec2<i32>(0, 0), 0);\n'}${blocks.join('\n')}
}
`,
    input: cases.flatMap((c) => c.input),
    given,
    samples: SAMPLES,
    bindings: {
      args: ARGS,
      results: RESULTS,
      ...(guard === undefined ? {} : { guard: Number(guard) }),
    },
    texel,
  };
}

export function webglJob(c: Case, fp64Flavor: Fp64Flavor, texel = 1): WebglJob {
  const { text: call, words } = callOf(
    c.form,
    GLSL,
    (type, name, value) =>
      value === undefined ? `${type} ${name};` : `${type} ${name} = ${value};`,
    (k) => `texelFetch(args, ivec2(${String(k)}, i), 0).x`,
  );
  const rows = Math.ceil(words.length / 4);
  const row = (r: number): string =>
    `uvec4(${upTo(4)
      .map((k) => words[4 * r + k] ?? '0u')
      .join(', ')})`;
  return {
    code: `${emitGlslModule(moduleOf([c.form]), 'fragment', { fp64Flavor })}
uniform highp usampler2D args;
layout(location = 0) out highp uvec4 result;
void main() {
  int i = int(gl_FragCoord.x);
  ${call}
  ${upTo(rows)
    .map((r) => `if (int(gl_FragCoord.y) == ${String(r)}) { result = ${row(r)}; }`)
    .join('\n  ')}
}
`,
    input: c.input,
    taken: c.taken,
    samples: SAMPLES,
    rows,
    texel,
  };
}
