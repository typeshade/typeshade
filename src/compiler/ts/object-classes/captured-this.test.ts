// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import {
  agreesWithTypeScript,
  fragmentProgram,
  typescriptValue,
} from '../../../testing/typescript-value.js';

const inMethod = (body: string): string =>
  `class C {\n  x: f32 = 7.;\n  q(): f32 { return this.x * 2.; }\n  r(): f32 {\n${body}\n  }\n}\n`;

const h = '    const h = (): f32 => this.x;\n';
const run = 'const c = new C();\nreturn c.r();';

describe('a method of an object literal calls a function that reads the this around it (issue #2441, Rule 8.17)', () => {
  const cases: readonly (readonly [form: string, body: string, value: number, before?: string])[] =
    [
      [
        'the method calls it',
        `${h}    const o = { x: 100., m(): f32 { return h() + 1.; } };\n    return o.m();`,
        8,
      ],
      [
        'a local function of the method calls it',
        `${h}    const o = { x: 100., m(): f32 { const k = (): f32 => h() + 1.; return k(); } };\n` +
          '    return o.m();',
        8,
      ],
      [
        'the method reads its own this beside it',
        `${h}    const o = { x: 100., m(): f32 { return h() + this.x; } };\n    return o.m();`,
        107,
      ],
      [
        'the function calls a method of the object',
        '    const h = (): f32 => this.q();\n' +
          '    const o = { m(): f32 { return h() + 1.; } };\n    return o.m();',
        15,
      ],
      [
        'the function calls another that reads it',
        `${h}    const g = (): f32 => h() * 2.;\n    const o = { m(): f32 { return g(); } };\n` +
          '    return o.m();',
        14,
      ],
      [
        'the function reads a let written later too',
        '    let a = 2.;\n    const h = (): f32 => this.x * a;\n' +
          '    const o = { m(): f32 { return h(); } };\n    a = 3.;\n    return o.m();',
        21,
      ],
      [
        'a nested literal, an outer literal and the class each have a this',
        `${h}    const o = { x: 100., m(): f32 {\n      const g = (): f32 => this.x;\n` +
          '      const p = { x: 1000., q(): f32 { return h() + g() * 2. + this.x; } };\n' +
          '      return p.q();\n    } };\n    return o.m();',
        1207,
      ],
      [
        'the accessors of the literal',
        `${h}    let s = 0.;\n    const o = {\n      get g(): f32 { return h() + 1.; },\n` +
          '      set g(v: f32) { s = v + h(); },\n    };\n    o.g = 3.;\n    return s * 100. + o.g;',
        1008,
      ],
      [
        'the literal is called where it is written',
        `${h}    return ({ m(): f32 { return h() + 1.; } }).m();`,
        8,
      ],
      [
        'the literal is in an arrow function of the method',
        `${h}    const k = (): f32 => {\n      const o = { m(): f32 { return h() + 1.; } };\n` +
          '      return o.m();\n    };\n    return k();',
        8,
      ],
      [
        'the literal is in a function declaration of the method',
        `${h}    function k(): f32 {\n      const o = { x: 100., m(): f32 { return h() + this.x; } };\n` +
          '      return o.m();\n    }\n    return k();',
        107,
      ],
      [
        'a function declaration hands it on',
        `${h}    function k(): f32 { return h() * 2.; }\n` +
          '    const o = { x: 100., m(): f32 { return k(); } };\n    return o.m() + k();',
        28,
      ],
      [
        'the function is generic',
        '    const h = <T>(v: T): f32 => this.x;\n' +
          '    const o = { x: 100., m(): f32 { return h(1.); } };\n    return o.m();',
        7,
      ],
      [
        'the function takes a function',
        '    const h = (g: () => f32): f32 => this.x + g();\n' +
          '    const o = { x: 100., m(): f32 { return h(() => 1.); } };\n    return o.m();',
        8,
      ],
      [
        'the function is handed on by the literal and by the method',
        `${h}    const o = { m(): f32 { return ap(h); } };\n    return o.m() + ap(h);`,
        16,
        'function ap(g: () => f32): f32 { return g() + 1.; }\n',
      ],
      [
        'the function is handed on by the method and then by the literal',
        `${h}    const o = { m(): f32 { return ap(h); } };\n    return ap(h) + o.m();`,
        16,
        'function ap(g: () => f32): f32 { return g() + 1.; }\n',
      ],
      [
        'an arrow function handed to map calls it',
        `${h}    const o = { m(): f32 {\n      const a: array<f32, 2> = [1., 2.];\n` +
          '      const b = a.map((v) => v * h());\n      return b[1];\n    } };\n    return o.m();',
        14,
      ],
      [
        'the function takes a function that reads the this of the literal',
        '    const h = (g: () => f32): f32 => this.x + g();\n' +
          '    const o = { y: 100., m(): f32 { return h(() => this.y); } };\n    return o.m();',
        107,
      ],
      [
        'the function takes a local function that reads the this of the literal',
        '    const h = (g: () => f32): f32 => g() * 2. + this.x;\n' +
          '    const o = { x: 100., m(): f32 { const k = (): f32 => this.x; return h(k); } };\n' +
          '    return o.m();',
        207,
      ],
      [
        'a generic function calls another that reads it',
        `${h}    const g = <T>(v: T): f32 => h() + a * 100.;\n    const a = 2.;\n` +
          '    const o = { x: 100., m(): f32 { return g(1.); } };\n    return o.m();',
        207,
      ],
      [
        'map takes the function in the method and in the literal',
        '    const h = (v: f32): f32 => this.x * v;\n    const a: array<f32, 2> = [1., 2.];\n' +
          '    const o = { m(): f32 { return a.map(h)[1]; } };\n    const t = a.map(h)[1];\n' +
          '    return o.m() + t;',
        28,
      ],
      [
        'a local copy of the method calls the function that takes a function',
        '    const h = (g: () => f32): f32 => this.x + g();\n    const o = { x: 100., m(): f32 {\n' +
          '      const k = (g: () => f32): f32 => h(g) * this.x;\n      return k(() => 2.);\n    } };\n' +
          '    return o.m();',
        900,
      ],
      [
        'a callback of the method calls the generic function',
        '    const h = <T>(v: T): f32 => this.x;\n' +
          '    const o = { x: 100., m(): f32 { return take((v) => h(v) * this.x); } };\n' +
          '    return o.m();',
        700,
        'function take(g: (v: f32) => f32): f32 { return g(2.); }\n',
      ],
      [
        'a callback of map hands on a function that reads the this of the literal',
        '    const h = (g: () => f32): f32 => this.x + g();\n' +
          '    const a: array<f32, 2> = [1., 2.];\n    const o = { x: 100., m(): f32 {\n' +
          '      return a.map((v) => h(() => v * this.x))[1];\n    } };\n    return o.m();',
        207,
      ],
      [
        'the names of the capture are taken',
        `${h}    const o = { captured_this: 3., m(this_: f32): f32 {\n` +
          '      return h() + this_ + this.captured_this;\n    } };\n    return o.m(1.);',
        11,
      ],
    ];
  for (const [form, body, value, before = ''] of cases) {
    it(form, () => {
      const classes = before + inMethod(body);
      expect(typescriptValue(fragmentProgram(run, classes))).toBe(value);
      agreesWithTypeScript(run, classes);
    });
  }

  it.each([
    [
      'a getter',
      'class C {\n  x: f32 = 7.;\n  get r(): f32 {\n    const h = (): f32 => this.x;\n' +
        '    const o = { x: 100., m(): f32 { return h(); } };\n    return o.m();\n  }\n}\n',
      'const c = new C();\nreturn c.r;',
    ],
    [
      'a field that holds a function',
      'class C {\n  x: f32 = 7.;\n  r = (): f32 => {\n    const h = (): f32 => this.x;\n' +
        '    const o = { x: 100., m(): f32 { return h(); } };\n    return o.m();\n  };\n}\n',
      run,
    ],
    [
      'a method of an object literal',
      '',
      'const o = { x: 7., m(): f32 {\n  const g = (): f32 => this.x;\n' +
        '  const p = { x: 100., q(): f32 { return g(); } };\n  return p.q();\n} };\nreturn o.m();',
    ],
    [
      'a static method',
      'class C {\n  static x: f32 = 7.;\n  static r(): f32 {\n    const h = (): f32 => this.x;\n' +
        '    const o = { x: 100., m(): f32 { return h(); } };\n    return o.m();\n  }\n}\n',
      'return C.r();',
    ],
  ] as const)('the this is the one of %s', (_, before, body) => {
    expect(typescriptValue(fragmentProgram(body, before))).toBe(7);
    agreesWithTypeScript(body, before);
  });
});

describe('a literal that could hold an old object is refused (issue #2441, Rules 8.17 and 12.5)', () => {
  const says = (problem: string): string =>
    `A method of an object literal calls a function that reads this "this". ${problem} That is ` +
    'not supported yet (change 0166, deviation D-11).';
  const written =
    'The literal holds a copy of that object, and the method around the literal can write it.';
  const outside =
    'The literal holds a copy of that object, and the literal is used in another way than ' +
    'through its members in the function that builds it.';
  const inherited = 'The method around the literal is compiled for more than one class.';
  const o = '    const o = { m(): f32 { return h(); } };\n';
  it.each([
    ['the method writes a field', written, inMethod(`${h}${o}    this.x = 9.;\n    return o.m();`)],
    [
      'the function writes a field',
      written,
      inMethod(
        '    const h = (): f32 => { this.x = 9.; return 1.; };\n' +
          `${o}    return o.m() + this.x;`,
      ),
    ],
    [
      'the constructor builds the literal',
      written,
      `class C {\n  x: f32 = 7.;\n  constructor() {\n${h}${o}    this.x = o.m();\n  }\n` +
        '  r(): f32 { return this.x; }\n}\n',
    ],
    [
      'the method hands the literal to a const',
      outside,
      inMethod(`${h}${o}    const p = o;\n    return p.m();`),
    ],
    [
      'the literal has a contract',
      outside,
      `interface S { m(): f32 }\n` +
        inMethod(`${h}    const o: S = { m(): f32 { return h(); } };\n    return o.m();`),
    ],
    [
      'an arrow function uses the literal',
      outside,
      inMethod(`${h}${o}    const k = (): f32 => o.m();\n    return k();`),
    ],
    [
      'a method of the literal is read as a value',
      outside,
      inMethod(`${h}${o}    const k = o.m;\n    return k();`),
    ],
    [
      'the subclass has the method too',
      inherited,
      `class C {\n  x: f32 = 7.;\n  v(): f32 { return 1.; }\n  r(): f32 {\n` +
        '    const h = (): f32 => this.v();\n' +
        `${o}    return o.m();\n  }\n}\nclass D extends C {\n  v(): f32 { return 2.; }\n}\n`,
    ],
  ] as const)('%s', (_, problem, before) => {
    const body = problem === inherited ? 'const c = new D();\nreturn c.r();' : run;
    bothRefuse(fragmentProgram(body, before), 'TS8099', says(problem));
  });

  const elsewhere =
    'The literal holds a copy of that object, and a function that runs while the literal is ' +
    'used can write it under another name.';
  const r = (param: string, write: string): string =>
    `class C {\n  x: f32 = 7.;\n  r(${param}): f32 {\n${h}${o}    ${write}\n    return o.m();\n  }\n}\n`;
  it.each([
    [
      'an object that holds the variable',
      r('d: { go(): void }', 'd.go();'),
      'const c = new C();\nconst d = { go(): void { c.x = 9.; } };\nreturn c.r(d);',
    ],
    [
      'an array of functions',
      r('d: array<() => void, 1>', 'd[0]();'),
      'const c = new C();\nconst d: array<() => void, 1> = [() => { c.x = 9.; }];\n' +
        'return c.r(d);',
    ],
    ['a module variable', `${r('', 'c.x = 9.;')}let c: C;\n`, 'c = new C();\nreturn c.r();'],
    [
      'a function that writes a module variable',
      `${r('', 'go();')}let c: C;\nfunction go(): void { c.x = 9.; }\n`,
      'c = new C();\nreturn c.r();',
    ],
  ] as const)('the object is written through %s', (_, before, body) => {
    bothRefuse(fragmentProgram(body, before), 'TS8099', says(elsewhere));
  });

  it('takes a method that writes another object of the class, which it builds', () => {
    const before = r('', 'const d = new C();\n    d.x = 9.;');
    agreesWithTypeScript(run, before);
  });

  it('a function value of the method would hold the object', () => {
    const before =
      `class C {\n  x: f32 = 7.;\n  r(): () => f32 {\n${h}` +
      '    const o = { m(): () => f32 { return h; } };\n    return o.m();\n  }\n}\n';
    const body = 'const c = new C();\nconst k = c.r();\nc.x = 9.;\nreturn k();';
    bothRefuse(
      fragmentProgram(body, before),
      'TS8099',
      '"h" is a function value, and it reads "this", an object that a function value would hold ' +
        'by reference: that is not supported yet (change 0162, deviation D5: the cell of a ' +
        'by-reference capture). Pass "this" as an argument, or call "h" where its value is needed.',
    );
  });

  it('a generic function of a static method reads the class from a literal', () => {
    const before =
      'class C {\n  static k: f32 = 7.;\n  static r(): f32 {\n' +
      '    const h = <T>(v: T): f32 => this.k;\n' +
      '    const o = { k: 100., m(): f32 { return h(1.); } };\n    return o.m();\n  }\n}\n';
    bothRefuse(
      fragmentProgram('return C.r();', before),
      'TS8035',
      `"this" names a method's object; a static function and a top-level function have none.`,
    );
  });

  it('a method returns the literal, and the caller writes the object after', () => {
    const before = `class C {\n  x: f32 = 7.;\n  mk() {\n${h}    return { m(): f32 { return h(); } };\n  }\n}\n`;
    const body = 'const c = new C();\nconst o = c.mk();\nc.x = 9.;\nreturn o.m();';
    bothRefuse(fragmentProgram(body, before), 'TS8099', says(outside));
  });
});
