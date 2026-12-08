import { describe, it } from 'vitest';
import { bothRefuse } from '../../../../testing/both-halves.js';

const CLASS_SENTENCE =
  'Cannot assign to "t.r" — "r" is readonly, so only the constructor of "S" may assign it.';
const INTERFACE_SENTENCE =
  'Cannot assign to "t.r" — "r" is readonly, and an interface has no constructor that may assign it.';

const onInterface = (op: string): string =>
  `"use typeshade";\ninterface S { readonly r: f32 }\nexport function f(s: S): f32 { let t = s; t.r ${op} 3.; return t.r; }\n`;
const onAlias = (op: string): string =>
  `"use typeshade";\ntype S = { readonly r: f32 };\nexport function f(s: S): f32 { let t = s; t.r ${op} 3.; return t.r; }\n`;
const onOptionalClass = (op: string): string =>
  `"use typeshade";\nclass S { readonly r: f32 | undefined; constructor() { this.r = undefined; } }\nexport function f(s: S): f32 { let t = s; t.r ${op} 3.; return 1.; }\n`;
const onClass = (op: string): string =>
  `"use typeshade";\nclass S { readonly r: f32; constructor() { this.r = 1.; } }\nexport function f(s: S): f32 { let t = s; t.r ${op} 3.; return t.r; }\n`;

describe('a write to a readonly field is refused once, in both halves (Rules 12.4, 12.7, OD-13)', () => {
  for (const op of ['=', '+=', '-=', '*=', '||=', '&&=', '??=']) {
    it(`${op} on a readonly interface field`, () => {
      bothRefuse(onInterface(op), 'TS8005', INTERFACE_SENTENCE);
    });
    it(`${op} on a readonly field of a type alias`, () => {
      bothRefuse(onAlias(op), 'TS8005', INTERFACE_SENTENCE);
    });
  }

  for (const op of ['??=', '=']) {
    it(`${op} on a readonly optional class field`, () => {
      bothRefuse(onOptionalClass(op), 'TS8005', CLASS_SENTENCE);
    });
  }

  it('??= on a readonly class field', () => {
    bothRefuse(onClass('??='), 'TS8005', CLASS_SENTENCE);
  });
});
