import { describe, expect, it } from 'bun:test';
import { TS_CODES } from '../codes.js';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';
import { agreesWithTypeScript, fragmentProgram } from '../../../testing/typescript-value.js';

// Verifies: Rule 8.25

const FIELDS = 'p: P = new P(); o: P = new P(); r: f32 = 1.;';
const P = 'class P { a: f32 = 1.; }\n';
const RUN = 'function run(f: () => void): void { f(); }\n';

const named = (object: string, call: string): string =>
  `const k = ${object}.p; k.a = 5.; ${call}; return k.a * 10. + ${object}.p.a + ${object}.r * 100.;`;

const stillUsed = (place: string): string =>
  `"k" names "${place}", and this statement puts another object there while "k" is still used. ` +
  `That is not supported yet (change 0142, stage 2). Read what you need from "k" before this ` +
  `statement.`;

const refused = (body: string, before: string, place: string): void => {
  bothRefuse(fragmentProgram(body, before), TS_CODES.UNSUPPORTED, [stillUsed(place)]);
};

const REPLACES = 'this.p = new P();';
const KEEPS = [
  ['writes the object', 'this.p.a = 7.;'],
  ['replaces another object', 'this.o = new P();'],
  ['writes a number', 'this.r += 1.;'],
] as const;

const holders: readonly (readonly [string, (does: string) => string])[] = [
  ['a field', (does) => `class D { ${FIELDS} w = (): void => { ${does} }; }`],
  [
    'a field over a method of the base',
    (does) =>
      `class A { ${FIELDS} w(): void {} }\nclass D extends A { w = (): void => { ${does} }; }`,
  ],
  [
    'a field over a static method of the base',
    (does) =>
      `class A { ${FIELDS} static w(): void {} }\nclass D extends A { w = (): void => { ${does} }; }`,
  ],
  [
    'a field of a mixin',
    (does) =>
      `type Ctor<T> = new (...args: any[]) => T;\nclass A { ${FIELDS} }\n` +
      `function M<T extends Ctor<A>>(Base: T) { return class extends Base { w = (): void => { ${does} }; }; }\n` +
      `class D extends M(A) { u(): f32 { return 1.; } }`,
  ],
];

describe('a function in a field that puts another object under a name (#3264)', () => {
  for (const [holder, declare] of holders)
    for (const call of ['d.w()', 'run(d.w)', 'const w = d.w; w()']) {
      const program = (does: string): string => `${P}${RUN}${declare(does)}\n`;
      const body = `const d = new D(); ${named('d', call)}`;
      it(`is refused: ${holder}, ${call}`, () => {
        refused(body, program(REPLACES), 'd.p');
      });
      for (const [what, does] of KEEPS)
        it(`keeps the name where it ${what}: ${holder}, ${call}`, () => {
          agreesWithTypeScript(body, program(does));
        });
    }

  for (const call of ['this.w()', 'run(this.w)'])
    it(`is refused where the base calls ${call} and a class below holds the function`, () => {
      const before =
        `${P}${RUN}class A { ${FIELDS} w(): void {} t(): f32 { ${named('this', call)} } }\n` +
        `class D extends A { w = (): void => { ${REPLACES} }; }\n`;
      refused('return new D().t();', before, 'this.p');
    });

  it('is refused where the field is private', () => {
    refused(
      'return new D().t();',
      `${P}class D { ${FIELDS} #w = (): void => { ${REPLACES} }; ` +
        `t(): f32 { ${named('this', 'this.#w()')} } }\n`,
      'this.p',
    );
  });

  it('is refused where the object stands inside another one', () => {
    refused(
      'const z = new Z(); const k = z.d.p; k.a = 5.; z.d.w(); return k.a * 10. + z.d.p.a;',
      `${P}class D { ${FIELDS} w = (): void => { ${REPLACES} }; }\nclass Z { d: D = new D(); }\n`,
      'z.d.p',
    );
  });

  it('is refused where the constructor of a class below a mixin takes the function', () => {
    const before =
      `type Ctor<T> = new (...args: any[]) => T;\n${P}` +
      `function put(q: A): f32 { q.p = new P(); return 0.; }\n` +
      `class A { ${FIELDS} constructor(readonly w: (q: A) => f32) {} ` +
      `t(): f32 { ${named('this', 'const z = this.w(this)')} } }\n` +
      `function M<T extends Ctor<A>>(Base: T) { return class extends Base { u: f32 = 1.; }; }\n` +
      `class D extends M(A) { v: f32 = 1.; }\n`;
    const { compiler, editor } = bothHalves(fragmentProgram('return new D(put).t();', before));
    const sentences = [
      `typeshade ${TS_CODES.UNSUPPORTED}: ${stillUsed('this.p')}`,
      `typeshade TS8073: "put" writes its parameter "q", the caller's object (q: A), and "this" ` +
        `is D. The place must be of exactly the parameter's type.`,
    ];
    expect(compiler).toEqual(sentences);
    expect(editor).toEqual(sentences);
  });

  it('is refused where a static function runs a static field of a class below', () => {
    refused(
      'return D.t();',
      `class A { static p: array<f32, 2> = [3., 4.]; static w(): void {} ` +
        `static t(): f32 { const k = A.p; k[0] = 5.; this.w(); return k[0] * 10. + A.p[0]; } }\n` +
        `class D extends A { static override w = (): void => { A.p = [1., 2.]; }; }\n`,
      'A.p',
    );
  });
});

describe('a held function of another object keeps the name', () => {
  const D = `class D { ${FIELDS} w = (): void => { ${REPLACES} }; }\n`;
  for (const [what, body, before] of [
    [
      'a second object of the class',
      `const d = new D(); const e = new D(); ${named('d', 'e.w()')}`,
      D,
    ],
    [
      'an object of another class',
      `const d = new Z(); const e = new D(); ${named('d', 'run(e.w)')}`,
      `${D}class Z { ${FIELDS} }\n`,
    ],
  ] as const)
    it(what, () => {
      agreesWithTypeScript(body, P + RUN + before);
    });
});

describe('a method of an object literal that puts another object under a name (#3264)', () => {
  const literal = (does: string): string =>
    `const o = { p: new P(), o: new P(), r: 1., w(): void { ${does} } };`;
  const CLASH = 'class W { w(): void {} }\n';
  for (const [what, before] of [
    ['alone', P],
    ['beside a class with a method of the name', P + CLASH],
  ] as const) {
    it(`is refused: ${what}`, () => {
      refused(`${literal(REPLACES)} ${named('o', 'o.w()')}`, before, 'o.p');
    });
    for (const [does, text] of KEEPS)
      it(`keeps the name where it ${does}: ${what}`, () => {
        agreesWithTypeScript(`${literal(text)} ${named('o', 'o.w()')}`, before);
      });
  }

  it('is refused where the statement itself replaces the field of the literal', () => {
    refused(`${literal('')} ${named('o', 'o.p = new P()')}`, P, 'o.p');
  });
});

describe('a function that an object literal holds (#3264)', () => {
  const A = `class D { ${FIELDS} }\ntype H = { w: () => void };\n`;
  const held = `const d = new D(); const h: H = { w: (): void => { d.p = new P(); } };`;
  for (const [what, before] of [
    ['alone', P + A],
    ['beside a class with a method of the name', `${P}${A}class C { w(): void {} }\n`],
    [
      'beside a literal with a method of the name',
      `${P}${A}type G = { w(): void };\n` +
        `function other(): f32 { const g: G = { w(): void {} }; return 1.; }\n`,
    ],
  ] as const)
    it(`is refused: ${what}`, () => {
      refused(`${held} ${named('d', 'h.w()')}`, before, 'd.p');
    });

  const made = `function mk(q: D): H { return { w: (): void => { q.p = new P(); } }; }\n`;
  it('is refused where another function made the literal', () => {
    refused(`const d = new D(); const h = mk(d); ${named('d', 'h.w()')}`, P + A + made, 'd.p');
  });

  it('keeps the name of an object of another class', () => {
    agreesWithTypeScript(
      `const e = new D(); const d = new Z(); const h = mk(e); ${named('d', 'h.w()')}`,
      `${P}${A}${made}class Z { ${FIELDS} }\n`,
    );
  });

  for (const [what, method] of [
    ['no other member of the name', ''],
    ['a literal with a method of the name', 'const g = { w(): void {} };'],
  ] as const)
    it(`is refused where a list assignment gives the function, beside ${what}`, () => {
      refused(
        `${method} const d = new D(); const h: H = { w: no }; ` +
          `[h.w] = [(): void => { d.p = new P(); }]; ${named('d', 'h.w()')}`,
        `${P}${A}function no(): void {}\n`,
        'd.p',
      );
    });

  it('is refused where a list assignment gives the function, beside a class method', () => {
    refused(
      `const d = new D(); const h: H = { w: no }; ` +
        `[h.w] = [(): void => { d.p = new P(); }]; ${named('d', 'h.w()')}`,
      `${P}${A}class C { w(): void {} }\nfunction no(): void {}\n`,
      'd.p',
    );
  });
});

describe('a function that reaches a call through a place the source does not name', () => {
  const W = `w: () => void = (): void => { ${REPLACES} };`;
  for (const [beside, field] of [
    ['alone', ''],
    ['beside a field with such a function', W],
  ] as const)
    for (const [what, given] of [
      ['a list assignment', 'let m: () => void = no; [m] = [g];'],
      ['a list with a cast', 'let m: () => void = no; [m] = [g as () => void];'],
      ['a function that returns it', 'let m: () => void = no; [m] = [id(g)];'],
      ['a fill', 'const fs: array<() => void, 1> = [no]; fs.fill(g); const m = fs[0];'],
    ] as const)
      it(`is refused where ${what} gives it, ${beside}`, () => {
        const go = `const g = (): void => { ${REPLACES} }; ${given} ${named('this', 'm()')}`;
        refused(
          'return new D().go();',
          `${P}function no(): void {}\nfunction id(f: () => void): () => void { return f; }\n` +
            `class D { ${FIELDS} ${field} go(): f32 { ${go} } }\n`,
          'this.p',
        );
      });

  for (const [beside, other] of [
    ['alone', ''],
    ['beside a class with such a function', `class B { p: P = new P(); ${W} }\n`],
  ] as const)
    it(`is refused where a shorthand property holds it, ${beside}`, () => {
      const go =
        `const f = (): void => { ${REPLACES} }; const h: S = { f }; ` +
        `let m: () => void = no; [m] = [h.f]; ${named('this', 'm()')}`;
      refused(
        'return new D().go();',
        `${P}function no(): void {}\ninterface S { f: () => void; }\n${other}` +
          `class D { ${FIELDS} go(): f32 { ${go} } }\n`,
        'this.p',
      );
    });
});
