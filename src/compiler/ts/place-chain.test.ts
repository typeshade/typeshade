import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { fragmentProgram } from '../../testing/typescript-value.js';

const FILE = `class Ball { x: f32; y: f32; }
const BALLS: array<Ball, 2> = [{ x: 1., y: 2. }, { x: 3., y: 4. }];
let hit: u32 = 1;
`;

describe('a name of an element', () => {
  it('reads the element of a module const once, since nothing writes it', () => {
    const { result } = bothTake(
      fragmentProgram('const b = BALLS[hit]; hit = 0; return b.x * 10. + b.y;', FILE),
    );
    expect(result.wgsl?.match(/BALLS\[/g)).toHaveLength(1);
  });
});
