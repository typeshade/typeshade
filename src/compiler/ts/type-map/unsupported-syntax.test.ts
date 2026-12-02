import { describe, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const LITERAL = '{ width: f32, height: f32 }';
const SENTENCE =
  `Unsupported type syntax "${LITERAL}". An object type needs a name where a type stands: ` +
  `declare it once with a type alias, and write that name in its place (Rule 4.2).`;

describe('an object type literal where a parameter type stands', () => {
  it('is refused with a remedy in a free function', () => {
    bothRefuse(
      `"use typeshade";
function f(t: f32, size: ${LITERAL}): f32 { return t + size.width; }
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(f(1, { width: 2, height: 3 }), 0, 0, 1); }`,
      'TS8002',
      SENTENCE,
    );
  });

  it('is refused once in a method, with no second sentence about the method', () => {
    bothRefuse(
      `"use typeshade";
class Frame { time: f32 = 0;
  update(t: f32, size: ${LITERAL}): void { this.time = t + size.width; } }
@fragment export function fs(p: builtin<"position">): vec4 {
  const frame = new Frame();
  frame.update(1, { width: 2, height: 3 });
  return vec4(frame.time, 0, 0, 1); }`,
      'TS8002',
      SENTENCE,
    );
  });

  it('is taken when a type alias names it', () => {
    bothTake(`"use typeshade";
type Size = ${LITERAL};
class Frame { time: f32 = 0;
  update(t: f32, size: Size): void { this.time = t + size.width; } }
@fragment export function fs(p: builtin<"position">): vec4 {
  const frame = new Frame();
  frame.update(1, { width: 2, height: 3 });
  return vec4(frame.time, 0, 0, 1); }`);
  });
});
