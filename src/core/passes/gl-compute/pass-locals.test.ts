// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { buildGlCompute } from '../gl-compute.js';

const LOCALS = 'o idx local lidx wl wid lid vi root word bits p0 k0 i0'.split(' ');

const program = (declaration: string, read: string): string => `"use typeshade";
${declaration}
declare const dst: storage<array<u32>, "read_write">;
let scratch: workgroup<array<u32, 4>>;
@compute([4]) export function main(
  gid: builtin<"global_invocation_id">,
  li: builtin<"local_invocation_index">,
  wg: builtin<"workgroup_id">,
  at: builtin<"local_invocation_id">,
) {
  scratch[li] = ${read} + gid.x + wg.x + at.x;
  workgroupBarrier();
  dst[gid.x] = scratch[li];
}
`;

const SHAPES: Record<string, (name: string) => string> = {
  uniform: (n) => program(`declare const ${n}: uniform<u32>;`, n),
  'module variable': (n) => program(`let ${n}: u32 = 2;`, n),
  constant: (n) => program(`const ${n}: u32 = 2;`, n),
  function: (n) => program(`function ${n}(): u32 { return 2; }`, `${n}()`),
  override: (n) => program(`const ${n}: override<u32> = 2;`, n),
};

const localsOf = (glsl: string): string[] => [
  ...[...glsl.matchAll(/^ +(?:uint|uvec3) (\w+)\b/gm)].map((m) => m[1]!),
  ...[...glsl.matchAll(/[(,] ?uint (\w+)(?=[,)])/g)].map((m) => m[1]!),
];

const passOf = (source: string): string =>
  buildGlCompute(bothTake(source).result.module, 'main').vertex;

describe('a local of a WebGL2 pass program gives way to a name of the author (#3226)', () => {
  for (const [shape, write] of Object.entries(SHAPES)) {
    it.each(LOCALS)(`a ${shape} named %s is hidden by no local or parameter`, (name) => {
      const glsl = passOf(write(name));
      expect(localsOf(glsl)).not.toContain(name);
    });
  }

  it('keeps each of its own names where no declaration of the author takes it', () => {
    const locals = localsOf(passOf(SHAPES.uniform!('gain')));
    expect(locals).toEqual(
      expect.arrayContaining(['vi', 'local', 'lidx', 'wl', 'wid', 'lid', 'root', 'word']),
    );
  });
});

describe('a parameter or a local named like a uniform is no read of the uniform (#3226)', () => {
  const shadowed = `"use typeshade";
declare const k: uniform<u32>;
declare const dst: storage<array<u32>, "read_write">;
function half(k: u32): u32 { let out = k; out += k; return out; }
function twice(x: u32): u32 { let k = x * 2; k += x; return k; }
function uniformRead(): u32 { return k + 1; }
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  dst[gid.x] = half(gid.x) + twice(gid.x) * 100 + uniformRead() * 10000;
}
`;

  it('reads the block member only where the name is the uniform', () => {
    const glsl = passOf(shadowed);
    expect([...glsl.matchAll(/\bk\.v\b/g)].length).toBe(1);
  });
});

describe('a parameter or a local with the prefix of the emulation gives way (#3226)', () => {
  it.each(['_phv0_La', '_phv1_seq0', '_phx_loop'])('%s', (name) => {
    const glsl = passOf(`"use typeshade";
declare const dst: storage<array<u32>, "read_write">;
let scratch: workgroup<array<u32, 4>>;
function twice(x: u32): u32 { let ${name} = x * 2; return ${name}; }
@compute([4]) export function main(${name}: builtin<"global_invocation_id">) {
  let La = twice(${name}.x);
  scratch[La % 4] = La;
  workgroupBarrier();
  dst[${name}.x] = scratch[La % 4] + La;
}
`);
    expect(glsl).not.toContain(`uvec3 ${name};`);
    expect(glsl).toContain(`ts${name.replace(/_+/g, '_')}`);
  });
});
