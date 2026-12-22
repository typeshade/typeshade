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

const secondName = (name: string, call: string): string =>
  `"${name}" would name an object that "${call}" gives back, which may already have a name, and ` +
  'the function writes an object after that. One object under two names is not supported yet ' +
  '(change 0142, stage 2). Read what you need from the call first, or write through the name ' +
  'that holds the object.';

describe('a receiver whose declaration the file does not say keeps the reading by name (issue #2482)', () => {
  const FIELD =
    'class G { v: f32 = 0.0; slice(): G { return this; } fill(x: f32): G { this.v = x; return this; } }\n' +
    'class B { xs = new G(); }\ninterface A { xs: array<u32, 2> }';
  const refused: readonly (readonly [string, string, string, string, string])[] = [
    [
      'an untyped field beside a typed field of the same name',
      FIELD,
      'const b = new B(); const ys = b.xs.slice(); ys.v = 5.0; return b.xs.v;',
      'ys',
      'b.xs.slice()',
    ],
    [
      'a local set from that field',
      FIELD,
      'const b = new B(); const q = b.xs; const ys = q.slice(); ys.v = 5.0; return q.v;',
      'ys',
      'q.slice()',
    ],
    [
      'a method fill of that field',
      FIELD,
      'const b = new B(); const h = b.xs.fill(3.0); h.v = 4.0; return b.xs.v;',
      'h',
      'b.xs.fill(3.0)',
    ],
  ];
  for (const [what, top, body, name, call] of refused) {
    it(`refuses a second name through ${what}`, () => {
      bothRefuse(program(top, body), 'TS8099', secondName(name, call));
    });
  }
});

describe('a class inside a namespace is read as that class (issue #2482)', () => {
  const NAMESPACED = (members: string, body: string): string =>
    program(
      `namespace N { export class C { ${members} }\nexport function h(): u32 { ${body} } }`,
      'return f32(N.h());',
    );
  const FIELD = 'xs: array<u32, 2> = [u32(1), u32(2)];';

  it('refuses a second name of what its method slice gives back', () => {
    bothRefuse(
      NAMESPACED(
        `${FIELD} slice(): array<u32, 2> { return this.xs; }`,
        'const c = new C(); const ys = c.slice(); c.xs[1] = u32(9); return ys[1];',
      ),
      'TS8099',
      secondName('ys', 'c.slice()'),
    );
  });

  it('refuses a second name of what its method map gives back', () => {
    bothRefuse(
      NAMESPACED(
        `${FIELD} map(k: u32): array<u32, 2> { return this.xs; }`,
        'const c = new C(); const ys = c.map(u32(1)); c.xs[1] = u32(9); return ys[1];',
      ),
      'TS8099',
      secondName('ys', 'c.map(u32(1))'),
    );
  });

  it('reads the value of its method fill as that method', () => {
    const source = NAMESPACED(
      'n: u32 = u32(0); fill(v: u32): u32 { this.n = v; return v; }',
      'const c = new C(); const k = c.fill(u32(3)); return k + c.n;',
    );
    expect(bothTake(source).result.eval('f')).toBe(6);
  });
});

describe('a slice of a map of an array is a copy beside an interface with slice (issue #2482)', () => {
  it('gives what TypeScript gives', () => {
    const source = program(
      'interface I { slice(): f32 }\nlet g: array<u32, 2> = [u32(1), u32(2)];',
      'const a = g.map((v) => v); const b = a.slice(); a[1] = u32(9); return f32(b[1]);',
    );
    expect(bothTake(source).result.eval('f')).toBe(2);
  });
});
