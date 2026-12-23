// Verifies: Rule 8.24, Rule 11.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import type { CpuValue } from '../../cpu-runtime.js';
import { dispatchCompute } from '../../debug/dispatch.js';
import { splitF64 } from '../../fp64/df64-lib.js';
import { compileModule } from '../../oracle.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType } from '../../ir/index.js';
import { f64T, mat2f64T, mat3f64T, vec3f64T } from '../../ir/types.js';
import { runGlModel } from '../../testing/gl-model.js';
import { fp64Lower } from '../fp64-lower.js';
import { buildGlCompute } from '../gl-compute.js';
import { Lanes } from './lanes.js';

const lanes = new Lanes(new Map());

const throughWords = (type: ShaderType) => {
  const v: Expr = { op: 'param', type, name: 'v' };
  const trip: FuncDecl = {
    name: 'trip',
    params: [{ name: 'v', type }],
    ret: type,
    body: [{ s: 'return', expr: lanes.value(type, lanes.words(type, v)) }],
  };
  const m: ModuleDecl = { consts: [], structs: [], bindings: [], funcs: [trip] };
  return compileModule(fp64Lower(m), { precision: 'f32' }).fns.trip!;
};

const doubles = (): number[] => {
  let seed = 970;
  const next = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 4294967296;
  };
  const known = [0, 1, -1, Math.PI, -Math.E, 1 / 3, 2 ** 100 / 3, 3e-30 / 7, Infinity, -Infinity];
  const drawn = Array.from({ length: 500 }, () => (next() * 2 - 1) * 10 ** (next() * 40 - 20));
  return [...known, ...drawn];
};

const planes = (xs: readonly number[]) => ({
  hi: xs.map((x) => splitF64(x)[0]),
  lo: xs.map((x) => splitF64(x)[1]),
});

describe('the state words of a double', () => {
  it('are its two parts, unchanged on a machine that rounds each f32 as the GPU does', () => {
    const scalar = throughWords(f64T);
    for (const x of doubles()) expect(scalar(splitF64(x)), String(x)).toEqual(splitF64(x));
  });

  it('are the two parts of each lane of a vector and of each column of a matrix', () => {
    const vector = planes([Math.PI, -1 / 3, 2 ** 60 / 7]);
    expect(throughWords(vec3f64T)(vector)).toEqual(vector);
    const matrix = {
      c0: planes([Math.PI, -1 / 3, 1e-9]),
      c1: planes([0.1, Infinity, 0.3]),
      c2: planes([1, 2 ** 60 / 7, -0.7]),
    };
    expect(throughWords(mat3f64T)(matrix)).toEqual(matrix);
  });

  it('are two for a scalar and two for each component', () => {
    expect([f64T, vec3f64T, mat2f64T, mat3f64T].map((t) => lanes.count(t))).toEqual([2, 6, 8, 18]);
  });

  it('start at the parts of the initializer, a value past the f32 range at an infinity', () => {
    const bits = (x: number): number => new Uint32Array(new Float32Array([x]).buffer)[0]!;
    const start = (value: number): Expr => ({ op: 'lit', type: f64T, value });
    expect(lanes.initial(f64T, start(0.1))).toEqual(splitF64(0.1).map(bits));
    expect(lanes.initial(f64T, start(1e39))).toEqual([bits(Infinity), 0]);
  });
});

describe('a double that a compute entry keeps in state on WebGL2', () => {
  const run = (source: string, bindings: Record<string, unknown>) => {
    const { module } = bothTake(source).result;
    const [oracle, model] = [0, 1].map(() => structuredClone(bindings) as Record<string, CpuValue>);
    dispatchCompute(module, 'run', 1, oracle!, { precision: 'f64' });
    runGlModel(module, 'run', 1, model!, { precision: 'f64' });
    return { module, oracle: oracle as unknown, model: model as unknown };
  };

  it('keeps an infinity that a storage element or a module variable holds', () => {
    const fine = 1 + 2 ** -30;
    const { oracle, model } = run(
      `"use typeshade";
declare const x: storage<array<f64>, "read_write">;
declare const v: storage<array<vec3f64>, "read_write">;
let kept: f64 = 1.;
@compute([1])
export function run(): void {
  kept = x[0];
  x[1] = kept;
  x[2] = x[3] * 2.;
  v[0] = v[1];
}
`,
      {
        x: [Infinity, 0, 0, -Infinity],
        v: [
          [0, 0, 0],
          [Infinity, fine, -Infinity],
        ],
      },
    );
    expect(model).toEqual(oracle);
    expect(model).toEqual({
      x: [Infinity, Infinity, -Infinity, -Infinity],
      v: [
        [Infinity, fine, -Infinity],
        [Infinity, fine, -Infinity],
      ],
    });
  });

  const matrixAcrossABarrier = `"use typeshade";
declare const turn: storage<array<f64>>;
declare const data: storage<array<f32>, "read_write">;
let tile: workgroup<array<f32, 4>>;
@compute([4])
export function run(li: builtin<"local_invocation_index">): void {
  const m = transpose(mat2<f64>(turn[0], turn[1], turn[2], turn[3]));
  tile[li] = data[li];
  workgroupBarrier();
  const v = m * vec2<f64>(f64(f32(li)), f64(1.));
  data[li] = tile[(li + 1) % 4] + f32((v.x - 1.) * 1e9) + f32(v.y);
}
`;

  it('keeps a matrix across a barrier, each component with its low part', () => {
    const turn = [1e-9, 1 + 3e-9, 0.25, -0.5];
    const { oracle, model } = run(matrixAcrossABarrier, { turn, data: [1, 2, 3, 4] });
    const written = (oracle as { data: number[] }).data.map(Math.fround);
    expect(written).toEqual([4.5, 6.75, 9, 7.25]);
    expect(model).toEqual({ turn: turn.map(splitF64).map(([hi, lo]) => hi + lo), data: written });
  });

  it('reads and writes the words with no arithmetic of the emulation', () => {
    const { module } = bothTake(matrixAcrossABarrier).result;
    const lines = buildGlCompute(module, 'run').vertex.split('\n');
    const kept = lines.filter((l) => /= floatBitsToUint\(_phv0_m\./.test(l));
    const read = lines.filter((l) => /uintBitsToFloat\(_phx_rt/.test(l));
    expect(kept.map((l) => /_phv0_m\.(.*)\)/.exec(l)![1])).toEqual(
      ['c0', 'c1'].flatMap((c) => ['x', 'y'].flatMap((k) => [`${c}.hi.${k}`, `${c}.lo.${k}`])),
    );
    const [wordsOfMatrix, wordsOfVector] = [8, 4];
    expect(read.join('\n').match(/uintBitsToFloat\(_phx_rt/g)).toHaveLength(
      wordsOfMatrix + wordsOfVector,
    );
    expect([...kept, ...read].filter((l) => l.includes('df64_'))).toEqual([]);
  });
});
