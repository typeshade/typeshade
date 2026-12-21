import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const CLASS_SENTENCE =
  'Cannot assign to "t.r" — "r" is readonly, so only the constructor of "S" may assign it.';
const ALIAS_SENTENCE =
  'Cannot assign to "t.r" — "r" is readonly, and an object type has no constructor that may assign it.';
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
      bothRefuse(onAlias(op), 'TS8005', ALIAS_SENTENCE);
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

describe('a derived type that declares a base readonly field again (Rules 12.4, 12.7)', () => {
  const write = 'export function f(s: S): f32 { let t = s; t.r = 2.; return t.r; }';

  it('takes a write when an interface drops readonly', () => {
    bothTake(
      `"use typeshade";\ninterface B { readonly r: f32 }\ninterface S extends B { r: f32 }\n${write}\n`,
    );
  });

  it('takes a write when a class drops readonly', () => {
    bothTake(
      `"use typeshade";\nclass B { readonly r: f32 = 1.; }\nclass S extends B { r: f32 = 2.; }\n${write}\n`,
    );
  });

  it('refuses a write when the derived interface keeps readonly', () => {
    bothRefuse(
      `"use typeshade";\ninterface B { readonly r: f32 }\ninterface S extends B { readonly r: f32 }\n${write}\n`,
      'TS8005',
      INTERFACE_SENTENCE,
    );
  });

  it('refuses a write to a base field that the derived interface does not declare again', () => {
    bothRefuse(
      `"use typeshade";\ninterface B { readonly r: f32 }\ninterface S extends B { q: f32 }\n${write}\n`,
      'TS8005',
      INTERFACE_SENTENCE,
    );
  });
});
