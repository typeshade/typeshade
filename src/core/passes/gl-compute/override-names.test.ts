// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { emitGlslModule, emitGlslStages } from '../../backends/glsl.js';
import { glslOverrideNames, pinOverrides } from '../../gl-overrides.js';
import { compileModule } from '../../oracle.js';
import { reflect } from '../../reflect.js';
import { buildGlCompute } from '../gl-compute.js';
import { takesEmulationName } from './emulation-prefix.js';

const source = (name: string, more = ''): string => `"use typeshade";
declare const xs: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
const ${name}: override<f32> = 0.5;
${more}
let tile: workgroup<array<f32, 8>>;
export function twice(): f32 { return ${name} * 2.; }
@compute([8]) export function main(
  gid: builtin<"global_invocation_id">,
  li: builtin<"local_invocation_index">,
): void {
  tile[li] = xs[gid.x] + ${name};
  workgroupBarrier();
  out[gid.x] = tile[7 - li];
}
`;

const read = (name: string, more = '') => {
  const { result } = bothTake(source(name, more));
  const names = glslOverrideNames(reflect(result.module));
  return { result, names, vertex: buildGlCompute(result.module, 'main').vertex };
};

const definesOf = (glsl: string): string[] =>
  [...glsl.matchAll(/^#define (\w+)/gmu)].map((m) => m[1]!);

const EMULATION_NAMES = [
  '_phx_pc',
  '_phLoad',
  '_phStore',
  '_phx_run',
  '_phx_mem0',
  '_phx_mem1',
  '_PhCtl',
];

describe('an override named like an emulation name takes a fresh GLSL spelling (#2226)', () => {
  it.each(EMULATION_NAMES)(
    '%s: the pass program defines the name that the record gives',
    (name) => {
      const { result, names, vertex } = read(name);
      expect(names).toEqual({ [name]: `ts${name}_` });
      expect(definesOf(vertex)).toEqual([`ts${name}_`]);
      expect(definesOf(vertex).filter(takesEmulationName)).toEqual([]);
      expect(result.wgsl).toContain(`override ${name}: f32`);
      expect(compileModule(result.module).fns['twice']!()).toBe(1);
    },
  );

  it.each(EMULATION_NAMES)('%s: a value the host sets by the authored name is pinned', (name) => {
    const { names, vertex } = read(name);
    const pinned = pinOverrides(vertex, { [name]: 3 }, names);
    expect(definesOf(pinned)).toEqual([`ts${name}_`, `ts${name}_`]);
    expect(pinned.split('\n')[1]).toBe(`#define ts${name}_ 3.0`);
  });

  it('leaves the samplers of the memory roots the names that the executor sets', () => {
    const { vertex } = read('_phx_mem1');
    const samplers = [...vertex.matchAll(/^uniform usampler2DArray (\w+);/gmu)].map((m) => m[1]!);
    expect(samplers).toEqual(expect.arrayContaining(['_phx_mem0', '_phx_mem1']));
  });

  it('avoids a constant that has the fresh spelling', () => {
    const { names, vertex } = read(
      '_phx_pc',
      'const ts_phx_pc_: f32 = 2.;\nexport function k(): f32 { return ts_phx_pc_; }',
    );
    expect(names).toEqual({ _phx_pc: 'ts_phx_pc_1' });
    expect(definesOf(vertex)).toEqual(['ts_phx_pc_1']);
  });

  it.each([
    [
      'a constant',
      'ts$phx$pc',
      'const _phx_pc: f32 = 7.;\nexport function k(): f32 { return _phx_pc; }',
    ],
    ['a function', 'ts__phx_pc', 'export function _phx_pc(): f32 { return 7.; }'],
    ['a `$` name', '$phx_pc', ''],
    ['a `__` name', '__phLoad', ''],
    [
      'the length word of an array',
      '$phx_len_x',
      'declare const x_: storage<array<f32>>;\nexport function k(): u32 { return x_.length; }',
    ],
  ])('the record and the program agree beside %s', (_case, name, more) => {
    const { names, vertex } = read(name, more);
    expect(definesOf(vertex)).toEqual([names[name]!]);
    expect(definesOf(vertex).filter(takesEmulationName)).toEqual([]);
  });

  it('sizes the workgroup by the authored name on WGSL', () => {
    const { result } = bothTake(`"use typeshade";
declare const out: storage<array<u32>, "read_write">;
const _phx_wg: override<u32> = 8;
@compute([_phx_wg]) export function main(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = _phx_wg;
}
`);
    expect(result.wgsl).toContain('@workgroup_size(_phx_wg');
    const { vertex, workgroupSize } = buildGlCompute(result.module, 'main');
    expect(workgroupSize).toEqual([8, 1, 1]);
    expect(definesOf(vertex)).toEqual(['ts_phx_wg_']);
  });

  it.each(['GAIN', '_gain', 'phx_pc', '_p'])('%s keeps its name', (name) => {
    const { names, vertex } = read(name);
    expect(names).toEqual({});
    expect(definesOf(vertex)).toEqual([name]);
  });

  it('a fragment program defines the name that the record gives', () => {
    const { result } = bothTake(`"use typeshade";
const _phx_pc: override<f32> = 0.5;
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(_phx_pc); }
`);
    expect(glslOverrideNames(reflect(result.module))).toEqual({ _phx_pc: 'ts_phx_pc_' });
    expect(definesOf(result.glsl!.fragment)).toEqual(['ts_phx_pc_']);
  });
});

describe('overrideValues of the GLSL emitters are keyed by the authored name (#2226)', () => {
  it.each([
    ['_phase', 'ts_phase_'],
    ['_phx_pc', 'ts_phx_pc_'],
    ['a$b', 'a_b_'],
    ['min', 'min_'],
    ['gain', 'gain'],
  ])('%s', (name, spelled) => {
    const { result } = bothTake(`"use typeshade";
const ${name}: override<f32> = 0.5;
@vertex export function vs(i: builtin<"vertex_index">): vec4 { return vec4(${name}); }
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(${name}); }
`);
    const opts = { overrideValues: { [name]: 3 } };
    const stages = emitGlslStages(result.module, opts);
    for (const glsl of [
      emitGlslModule(result.module, 'fragment', opts),
      stages.vertex,
      stages.fragment,
    ]) {
      expect(glsl).toContain(`#define ${spelled} 3.0\n`);
      expect(glsl).not.toContain('#ifndef');
    }
  });
});
