import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { needsLockstep } from './dispatch.js';

const DEPTH = 8;
const chainTo = (leaf: string): string => {
  const helpers = Array.from(
    { length: DEPTH },
    (_, i) => `function h${i + 1}(x: f32): f32 { return h${i}(x) + h${i}(x + 1.); }`,
  );
  return `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
declare const count: storage<atomic<u32>, "read_write">;
function h0(x: f32): f32 { ${leaf} return x; }
${helpers.join('\n')}
@compute([1, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = h${DEPTH}(1.);
}
`;
};

describe('needsLockstep through helpers that each call the one below twice', () => {
  it('reads the lowest helper once', () => {
    const module = bothTake(chainTo('')).result.module;
    const leaf = module.funcs.find((f) => f.name === 'h0')!;
    let reads = 0;
    Object.defineProperty(leaf.body[0]!, 'probe', {
      enumerable: true,
      get: () => {
        reads++;
        return undefined;
      },
    });
    expect(needsLockstep(module, 'k', new Set())).toBe(false);
    expect(reads).toBe(1);
  });

  it('finds an atomic operation in the lowest helper', () => {
    const module = bothTake(chainTo('atomicAdd(count, 1);')).result.module;
    expect(needsLockstep(module, 'k', new Set())).toBe(true);
  });

  it('finds a lowest helper that runs on the interpreter', () => {
    const module = bothTake(chainTo('')).result.module;
    expect(needsLockstep(module, 'k', new Set(['h0']))).toBe(true);
  });
});
