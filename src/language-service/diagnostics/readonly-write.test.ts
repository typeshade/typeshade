import { describe, it } from 'bun:test';
import { bothRefuse } from '../../testing/both-halves.js';

const SENTENCE = (written: string): string =>
  `Cannot assign to "frame" — it is a read-only resource.${written}`;

const program = (write: string): string => `"use typeshade";
class Frame { time: f32; size: vec2; }
declare const frame: uniform<Frame>;
@fragment export function fs(p: builtin<"position">): vec4 {
  ${write}
  return vec4(frame.size, frame.time, 1); }`;

describe('a write through a uniform is refused once in the editor (Rules 12.5, 12.7)', () => {
  for (const write of ['frame.size.x = 3;', 'frame.time = 3;', 'frame.size[0] = 3;']) {
    it(write, () => {
      const probe = bothRefuse(program(write), 'TS8005', SENTENCE(''));
      void probe;
    });
  }
});
