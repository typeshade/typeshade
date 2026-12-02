import { describe, it, expect } from 'vitest';
import { bothTake } from '../../../testing/both-halves.js';

describe('probe', () => {
  it('owner example', () => {
    const h = bothTake(`"use typeshade";
class Frame { time: f32 = 0;
  update(t: f32, size: { width: f32, height: f32 }): void { this.time = t + size.width; } }
@fragment export function fs(p: builtin<"position">): vec4 {
  const frame = new Frame();
  frame.update(1, { width: 2, height: 3 });
  return vec4(frame.time, 0, 0, 1); }`);
    console.log(h.result.wgsl);
    expect(1).toBe(1);
  });
});
