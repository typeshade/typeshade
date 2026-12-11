// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothTake } from '../../../testing/both-halves.js';
import { buildGlCompute } from '../gl-compute.js';
import { takesEmulationName } from './emulation-names.js';

const NAMES = [
  '_phLoad',
  '_phStore',
  '_phx_pc',
  '_phx_run',
  '_phx_wg',
  '_phx_ln',
  '_phx_t0',
  '_phx_ctl',
  '_phx_mem0',
] as const;

const KERNEL = `
let tile: workgroup<array<f32, 8>>;
@compute([8, 1, 1]) export function main(
  gid: builtin<"global_invocation_id">,
  li: builtin<"local_invocation_index">,
): void {
  tile[li] = xs[gid.x] + USE;
  workgroupBarrier();
  out[gid.x] = tile[7 - li];
}
`;
const HEADER = `"use typeshade";
declare const xs: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
`;

const SOURCES: readonly { where: string; source: (n: string) => string }[] = [
  {
    where: 'a module constant',
    source: (n) => `${HEADER}const ${n} = 3.;${KERNEL.replace('USE', n)}`,
  },
  {
    where: 'a helper function',
    source: (n) =>
      `${HEADER}function ${n}(a: f32): f32 { let acc = 0.; for (let j = 0; j < 3; j++) { acc += a * f32(j); if (acc > 100.) { break; } } return acc; }${KERNEL.replace('USE', `${n}(1.)`)}`,
  },
];

const declarations = (glsl: string, name: string): number =>
  [...glsl.matchAll(new RegExp(`^(?:const |uniform )?\\w+ ${name}\\b(?!\\.)`, 'gmu'))].length;

describe('the WebGL2 compute emulation does not take the name of an authored module name (#2141)', () => {
  for (const name of NAMES) {
    for (const position of SOURCES) {
      it(`${name} as ${position.where} is declared once`, () => {
        const { result } = bothTake(position.source(name));
        const program = buildGlCompute(result.module, 'main');
        expect(declarations(program.vertex, name)).toBeLessThanOrEqual(1);
        expect(program.vertex).toContain(`ts${name}_`);
        expect(result.wgsl).toContain(name);
      });
    }
  }

  it('names every name that the emulation adds with a prefix that an authored name gives up', () => {
    const { result } = bothTake(SOURCES[0]!.source('plain'));
    const program = buildGlCompute(result.module, 'main');
    const declared = [...program.vertex.matchAll(/^(?:uniform |const )?\w+ (_\w+)\b/gmu)].map(
      (m) => m[1]!,
    );
    const added = declared.filter(takesEmulationName);
    expect(added).toEqual(expect.arrayContaining(['_phLoad', '_phStore', '_phx_run', '_phx_pc']));
    expect(declared.filter((n) => /^_(?:ph|Ph)/u.test(n))).toEqual(added);
  });

  it('keeps the bytes of a program that has no such name', () => {
    const { result } = bothTake(SOURCES[0]!.source('plain'));
    expect(buildGlCompute(result.module, 'main').vertex).not.toMatch(/ts_ph/u);
  });
});
