// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { buildGlCompute } from '../gl-compute.js';
import type { ModuleDecl } from '../../ir/nodes.js';
import { clearEmulationNames } from './emulation-names.js';
import { takesEmulationName } from './emulation-prefix.js';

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
  [
    ...glsl.matchAll(
      new RegExp(`^(?:(?:const |uniform )?\\w+ ${name}\\b(?!\\.)|\\} ${name};)`, 'gmu'),
    ),
  ].length;

const workgroupSource = (n: string): string =>
  `${HEADER}let ${n}: workgroup<array<f32, 8>>;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">, li: builtin<"local_invocation_index">): void {
  ${n}[li] = xs[gid.x];
  workgroupBarrier();
  out[gid.x] = ${n}[7 - li];
}
`;

const structSource = (n: string): string =>
  `${HEADER}interface ${n} { nwg: f32; misc: f32; }
function mk(x: f32): ${n} { return { nwg: x, misc: x * 2. }; }
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  const c = mk(xs[gid.x]);
  workgroupBarrier();
  out[gid.x] = c.misc + c.nwg;
}
`;

const uniformSource = (n: string): string =>
  `"use typeshade";
declare const ${n}: uniform<f32>;
declare const out: storage<array<f32>, "read_write">;
@compute([8, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void { out[gid.x] = ${n} + f32(gid.x); }
`;

const withoutDeclRef = <T>(o: T): T => {
  if (Array.isArray(o)) return o.map(withoutDeclRef) as T;
  if (o === null || typeof o !== 'object') return o;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (k !== 'declRef') out[k] = k === 'type' ? v : withoutDeclRef(v);
  }
  return out as T;
};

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

  it('keeps the pass program when two authored declarations also share a name (issue #2577)', () => {
    const loop = 'let s = 0.; for (let i = 0; i < 3; i++) { s += y * f32(i); } return s;';
    const { result } = bothTake(`${HEADER}
class A { static K: f32 = 2.; }
function A_K(y: f32): f32 { ${loop} }
function _phx(y: f32): f32 { ${loop} }
@compute([8]) export function main(id: builtin<"global_invocation_id">): void {
  out[id.x] = A_K(xs[id.x]) * A.K * _phx(1.);
}
`);
    const program = buildGlCompute(result.module, 'main');
    expect(declarations(program.vertex, 'A_K')).toBe(1);
    expect(program.vertex).toContain('float A_K_(');
  });

  it('returns the module itself when no name takes an emulation name', () => {
    const { result } = bothTake(SOURCES[0]!.source('plain'));
    const cleared = clearEmulationNames(result.module);
    expect(cleared.module).toBe(result.module);
    expect(cleared.authoredBindings.size).toBe(0);
  });

  for (const name of ['_phx_run', '_phx_wg', '_phx_t0']) {
    it(`${name} as a module variable is declared once and respelled`, () => {
      const { result } = bothTake(workgroupSource(name));
      const program = buildGlCompute(result.module, 'main');
      expect(declarations(program.vertex, name)).toBeLessThanOrEqual(1);
      expect(program.roots.map((r) => r.name)).toContain(`ts${name}_`);
      expect(result.wgsl).toContain(name);
    });
  }

  for (const name of ['_PhCtl', '_PhFoo']) {
    it(`${name} as a struct that the host does not name is respelled`, () => {
      const { result } = bothTake(structSource(name));
      const program = buildGlCompute(result.module, 'main');
      const declared = [...program.vertex.matchAll(/^struct (\w+)/gmu)].map((m) => m[1]!);
      expect(declared).toContain(`ts${name}_`);
      expect(declared.filter((n) => n === name).length).toBeLessThanOrEqual(1);
      expect(program.vertex).toContain(`ts${name}_`);
    });
  }

  for (const name of ['_phx_ctl', '_phLoad', '_phx_pc']) {
    it(`${name} as a uniform binding keeps its authored name in the record`, () => {
      const { result } = bothTake(uniformSource(name));
      const program = buildGlCompute(result.module, 'main');
      const record = program.uniforms.find((u) => u.name === name)!;
      expect(record).toBeDefined();
      expect(program.vertex).toMatch(new RegExp(`uniform ${record.block} \\{`, 'u'));
      expect(declarations(program.vertex, name)).toBeLessThanOrEqual(1);
      expect(program.vertex).toContain(`ts${name}_`);
    });
  }

  it('respells a call that carries no declRef to the helper the module declares', () => {
    const { result } = bothTake(SOURCES[1]!.source('_phLoad'));
    const bare = withoutDeclRef(result.module) as ModuleDecl;
    expect(JSON.stringify(bare)).not.toContain('declRef');
    const program = buildGlCompute(bare, 'main');
    expect(program.vertex).toContain('ts_phLoad_(1.0)');
    expect(program.vertex).not.toMatch(/\b_phLoad\(1\.0\)/u);
  });
});

describe('a storage binding named like an emulation name keeps its values (#3226)', () => {
  const program = (from: string, to: string): string => `"use typeshade";
declare const ${from}: storage<array<u32>>;
declare const ${to}: storage<array<u32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  let acc = 0;
  for (let i = 0; i < 3; i++) { acc += ${from}[gid.x] + u32(i); }
  ${to}[gid.x] = acc + u32(${from}.length) + ${to}[gid.x];
}
`;
  const built = (from: string, to: string) =>
    buildGlCompute(bothTake(program(from, to)).result.module, 'main');

  it.each(['_phx_t0', '_phv0_acc', '_phx_pc', '_phx_loop', '_PhCtl'])(
    '%s: the pass program is the one of any other name, and the record keeps this one',
    (name) => {
      for (const [from, to] of [
        [name, 'dst'],
        ['src', name],
      ] as const) {
        const program = built(from, to);
        const plain = built('src', 'dst');
        const lengths = (glsl: string) => glsl.replace(/_phx_len_\w+/g, '_phx_len_');
        expect(lengths(program.vertex)).toBe(lengths(plain.vertex));
        expect(program.roots.map((r) => r.name).sort()).toEqual([from, to].sort());
      }
    },
  );
});
