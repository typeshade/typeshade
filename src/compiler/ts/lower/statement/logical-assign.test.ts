import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../../testing/both-halves.js';

const READONLY_FIELD = (op: string, value: string): string =>
  `"use typeshade";\nclass S { readonly r: f32; constructor() { this.r = 1.; } }\nexport function f(s: S): f32 { let t = s; t.r ${op} ${value}; return t.r; }\n`;

const SENTENCE =
  'Cannot assign to "t.r" — "r" is readonly, so only the constructor of "S" may assign it.';

describe('a logical assignment that writes a read-only target', () => {
  for (const op of ['=', '+=', '||=', '&&=']) {
    it(`${op} on a readonly field gives the sentence of =, naming the field, in both halves`, () => {
      bothRefuse(READONLY_FIELD(op, '3.'), 'TS8005', SENTENCE);
    });
  }

  it.each(['||=', '&&='])('%s on a const local gives the sentence of =, in both halves', (op) => {
    bothRefuse(
      `"use typeshade";\nexport function f(x: bool): bool { const t = x; t ${op} true; return t; }\n`,
      'TS8005',
      'Cannot assign to "t" — it is declared with const.',
    );
  });

  it.each(['||=', '&&='])('%s on a read-only resource gives the sentence of =', (op) => {
    const source = `"use typeshade";\nclass F { time: f32 = 0.; }\ndeclare const frame: uniform<F>;\nexport function f(): f32 { frame.time ${op} 3.; return frame.time; }\n`;
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([
      'typeshade TS8005: Cannot assign to "frame" — it is a read-only resource.',
    ]);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('keeps the TS8099 of a writable target, in both halves', () => {
    bothRefuse(
      `"use typeshade";\nclass S { b: bool = false; }\nexport function f(s: S): bool { let t = s; t.b ||= true; return t.b; }\n`,
      'TS8099',
      'Unsupported expression statement "t.b ||= true;".',
    );
  });
});
