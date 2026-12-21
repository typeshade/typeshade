import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const program = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function f(): f32 {\n  ${body}\n}\n`;

const OTHERS: readonly (readonly [string, string])[] = [
  ['no other declaration', ''],
  ['a class with a method fill', 'class Q { fill(): f32 { return 0.0; } }'],
  ['an interface with a member fill', 'interface I { fill(): f32 }'],
];

describe('xs.fill() goes by the receiver, not by a member name (issue #2482)', () => {
  for (const [other, declaration] of OTHERS) {
    it(`refuses one object in every element of an array with ${other}`, () => {
      bothRefuse(
        program(
          `class P { x: f32 = 0.0; }\n${declaration}`,
          'const p = new P(); const a = [new P(), new P()]; a.fill(p); p.x = 4.0; a[0].x = 2.0; return a[1].x;',
        ),
        'TS8099',
        '"p" is stored in a second place here, and it is used after that. One object under two ' +
          'names is not supported yet (change 0142, stage 3). Store it where it is last used, or ' +
          'build a new object for the second place.',
      );
    });

    it(`refuses a use of the value of xs.fill() with ${other}`, () => {
      bothRefuse(
        program(
          declaration,
          'const a = [u32(1), u32(2)]; const ys = a.fill(u32(3)); a[0] = u32(5); return f32(ys[0]);',
        ),
        'TS8099',
        '"a.fill(u32(3))" gives back the array it fills, and a use of that value is not supported ' +
          'yet. Call it on its own line, then use "a".',
      );
    });
  }

  it('reads c.fill() of a class with a method fill as that method', () => {
    const source = program(
      'class C { n: u32 = u32(0); fill(v: u32): u32 { this.n = v; return v; } }',
      'const c = new C(); const k = c.fill(u32(3)); return f32(k) + f32(c.n) * 10.0;',
    );
    expect(bothTake(source).result.eval('f')).toBe(33);
  });
});
