import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	${body}
	return vec4(f32(acc), 0., 0., 1.);
}
`;

const UNPROVEN = (name: string, edit: string): string =>
  `The compiler cannot prove that the u32 bits and the TypeScript value of "${name}" agree, so the "f32()" does not say which value it means. Write "${edit}" for the ${edit.startsWith('i32') ? 'i32' : 'u32'} value.`;
const WRAPS = (name: string, edit: string): string =>
  `"${name}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means. Write "${edit}" for the u32 value.`;

describe('issue 2387: a write into an element of an array with no written type (Rule 5.1)', () => {
  it.each([
    [
      'a plain write',
      'xs[1] = 3000000000 | 0; const acc = xs[1];',
      WRAPS('acc', 'const acc: u32 = xs[1]'),
    ],
    [
      'a compound write',
      'xs[1] |= 3000000000; const acc = xs[1];',
      UNPROVEN('acc', 'const acc: u32 = xs[1]'),
    ],
    [
      'a write through an alias',
      'const ys = xs; ys[0] = 3000000000 | 0; const acc = xs[0];',
      WRAPS('acc', 'const acc: u32 = xs[0]'),
    ],
    [
      'a destructuring write',
      '[xs[0]] = [3000000000 | 0]; const acc = xs[0];',
      UNPROVEN('acc', 'const acc: u32 = xs[0]'),
    ],
    ['fill', 'xs.fill(3000000000 | 0); const acc = xs[1];', WRAPS('acc', 'const acc: u32 = xs[1]')],
    [
      'a write through a non-null alias',
      'const ys = xs!; ys[0] = 3000000000 | 0; const acc = xs[0];',
      WRAPS('acc', 'const acc: u32 = xs[0]'),
    ],
    [
      'fill through a non-null',
      'xs!.fill(3000000000 | 0); const acc = xs[0];',
      WRAPS('acc', 'const acc: u32 = xs[0]'),
    ],
    [
      'a write through an as alias',
      'const ys = xs as array<u32, 2>; ys[0] = 3000000000 | 0; const acc = xs[0];',
      WRAPS('acc', 'const acc: u32 = xs[0]'),
    ],
  ])('refuses %s in both halves', (_name, body, sentence) => {
    bothRefuse(program(`const xs = [u32(1), u32(2)]; ${body}`), 'TS8003', sentence);
  });

  it('refuses the variable of a for-of over the array in both halves', () => {
    bothRefuse(
      program(
        'const xs = [u32(1), u32(2)]; xs[1] = 3000000000 | 0; let acc = 0.; for (const x of xs) { acc = acc + f32(x); }',
      ),
      'TS8003',
      UNPROVEN('x', 'i32(x)'),
    );
  });

  it('takes a write of a typed value in both halves', () => {
    const h = bothTake(program('const xs = [u32(1), u32(2)]; xs[1] = u32(7); const acc = xs[1];'));
    expect(h.hover('acc')).toContain('u32');
  });

  it.each([
    ['a bit-mask write', 'const xs = [u32(1), u32(2)]; xs[1] = 1 << 4; const acc = xs[1];'],
    ['a bit-mask fill', 'const xs = [u32(1), u32(2)]; xs.fill(0xff & 0x0f); const acc = xs[1];'],
    [
      'an array that only shares a scalar with the written one',
      'const xs = [u32(1), u32(2)]; const ys = [u32(3), u32(4)]; const z = xs[0] + ys[0]; xs[1] = 3000000000 | 0; const acc = ys[1];',
    ],
    ['a vector constructor', 'const v = vec2u(1, 2); v[0] = 3000000000 | 0; const acc = v[1];'],
  ])('takes %s in both halves', (_name, body) => {
    bothTake(program(body));
  });

  it('takes a write into an array with a written type in both halves (an annotation ends the origin)', () => {
    bothTake(
      program(
        'const xs: array<u32, 2> = [u32(1), u32(2)]; xs[1] = 3000000000 | 0; const acc = xs[1];',
      ),
    );
  });
});
