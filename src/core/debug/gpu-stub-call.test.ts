import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { CpuTexture } from '../cpu-texture.js';

const SOURCE = `"use typeshade";
declare const acc: texture_storage_2d<"r32float", "read_write">;
declare const out: storage<array<f32>, "read_write">;
@compute([2]) export function cs(g: builtin<"global_invocation_id">): void {
  const p = vec2i(i32(g.x), 0);
  textureStore(acc, p, vec4(textureLoad(acc, p).x + 1.));
  out[g.x] = textureLoad(acc, p).x;
}
`;

function dispatched(make: typeof compileModule): number[] {
  const { result } = bothTake(SOURCE);
  const cpu = make(result.module);
  const out = [0, 0];
  cpu.setBinding('acc', new CpuTexture(2, 1, 'r32float') as never);
  cpu.setBinding('out', out);
  cpu.dispatch('cs', 1);
  return out;
}

describe('the stepping walk reads and writes a bound CPU texture', () => {
  it('dispatch of the oracle equals dispatch of the JS twin', () => {
    expect(dispatched(compileModuleJs)).toEqual([1, 1]);
    expect(dispatched(compileModule)).toEqual(dispatched(compileModuleJs));
  });

  it('a call on a binding that is no CPU texture is still refused', () => {
    const { result } = bothTake(SOURCE);
    const cpu = compileModule(result.module);
    cpu.setBinding('acc', 0);
    cpu.setBinding('out', [0, 0]);
    expect(() => cpu.dispatch('cs', 1)).toThrow(/'textureLoad' is GPU-only and not computable/);
  });
});
