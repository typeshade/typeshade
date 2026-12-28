import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const shader = (text: string): string => `"use typeshade";\n${text}\n`;

const none = (name: string): string =>
  `"T" has no constraint, so "${name}" does not take a value of it. ` +
  `Write a constraint that "${name}" takes.`;

const told = (name: string): string => `typeshade TS8003: ${none(name)}`;

const taking = (body: string, argument: string): string =>
  `function g<T>(v: T) { ${body} }\nexport function k(x: ${argument}) { return g(x); }`;

const REFUSED: readonly (readonly [string, string, string])[] = [
  ['the one argument', 'export function g<T>(v: T) { return normalize(v); }', 'normalize'],
  ['the second argument', 'export function g<T>(v: T) { return max(1.0, v); }', 'max'],
  ['beside a named f32', 'export function g<T>(v: T, x: f32) { return max(x, v); }', 'max'],
  ['two type parameters', 'export function g<T, U>(v: T, u: U) { return max(v, u); }', 'max'],
  ['a member of Math', 'export function g<T>(v: T) { return Math.sin(v); }', 'Math.sin'],
  [
    'a stored member of Math',
    'export function g<T>(v: T) { const a = Math.sin(v); return 1.0; }',
    'Math.sin',
  ],
  [
    'a member of Math with no builtin of its name',
    'export function g<T>(v: T) { return Math.hypot(v, v); }',
    'Math.hypot',
  ],
  ['a conversion', 'export function g<T>(v: T) { return f32(v); }', 'f32'],
  ['select', 'export function g<T>(v: T) { return select(v, v, true); }', 'select'],
  ['a method', 'export class A<T> { f(v: T) { return length(v); } }', 'length'],
  ['an annotated local', 'export function g<T>(v: T) { let a: T = v; return abs(a); }', 'abs'],
  ['a callee in parentheses', 'export function g<T>(v: T) { return (sin)(v); }', 'sin'],
  ['an argument in parentheses', 'export function g<T>(v: T) { return sin((v)); }', 'sin'],
  ['a generic that is instantiated with i32', taking('return sin(v);', 'i32'), 'sin'],
  [
    'a literal that the instantiation reports too',
    taking('return clamp(v, 0.0, 1.0);', 'i32'),
    'clamp',
  ],
  ['a report at the call', taking('return f32(v);', 'vec3'), 'f32'],
  ['a report at a call of Math', taking('return Math.sin(v);', 'vec3'), 'Math.sin'],
];

const BOX = 'class S<U> { constructor(public t: U) {} }\n';

const HOLD = 'function h<U>(u: U): U { return u; }\n';

const LEFT_TO_THE_EDITOR: readonly (readonly [string, string, readonly string[]])[] = [
  ['a ternary', 'export function g<T>(v: T, c: bool) { return abs(c ? v : v); }', ['2769']],
  [
    'a method result',
    'class B { id<U>(u: U): U { return u; } }\n' +
      'export function g<T>(v: T) { const b = new B(); return abs(b.id(v)); }',
    ['2769'],
  ],
  [
    'a value that a vector constructor takes too',
    'export function g<T>(v: T) { const a = vec3(v); return abs(v); }',
    ['2769', '2769'],
  ],
  ['an element of a list', 'export function g<T>(v: T[]) { return abs(v[0]); }', ['2769']],
  ['a list', 'export function g<T>(v: array<T, 3>) { return max(v); }', ['2345']],
  ['any', 'export function g<T>(v: T, w: f32) { return max(v, w as any); }', []],
  [
    'a callback',
    'function each<U>(u: U, f: (x: U) => f32): f32 { return f(u); }\n' +
      'export function g<T>(v: T) { return each(v, (x) => abs(x)); }',
    ['2769'],
  ],
  ['the constraint {}', 'export function g<T extends {}>(v: T) { return abs(v); }', ['2769']],
  [
    'the constraint object',
    'export function g<T extends object>(v: T) { return abs(v); }',
    ['2769'],
  ],
  ['a union with T', 'export function g<T>(v: T | f32) { return abs(v); }', ['2769']],
  ['an optional parameter', 'export function g<T>(v?: T) { return abs(v); }', ['2769']],
  ['a rest parameter', 'export function g<T>(...v: T) { return abs(v); }', ['2370', '2769']],
  ['the result of a function', `${HOLD}export function g<T>(v: T) { return abs(h(v)); }`, ['2769']],
  [
    'a kept result of a function',
    `${HOLD}export function g<T>(v: T) { const a = h(v); return abs(v); }`,
    ['2769'],
  ],
  [
    'a variable with no written type',
    'export function g<T>(v: T) { const a = v; return abs(a); }',
    ['2769'],
  ],
  [
    'a field of this',
    `${BOX}class P<T> { constructor(public t: T) {} f() { return abs(this.t); } }`,
    ['2769'],
  ],
  ['a negative number beside T', 'export function g<T>(v: T) { return max(v, -1.0); }', ['2769']],
  ['a type argument', 'export function g<T>(v: T) { return abs<f32>(v); }', ['2769']],
  ['the type argument any', 'export function g<T>(v: T) { return abs<any>(v); }', []],
  [
    'an alias of any as type argument',
    'type Q = any;\nexport function g<T>(v: T) { return abs<Q>(v); }',
    [],
  ],
  ['too many arguments', 'export function g<T>(v: T) { return sin(v, v); }', ['2554']],
  ['too few arguments', 'export function g<T>(v: T) { return dot(v); }', ['2554']],
  ['a vector constructor', 'export function g<T>(v: T) { return vec3(v); }', ['2769']],
  [
    'a texture builtin',
    'export function g<T>(t: texture_2d<f32>, s: sampler, v: T) { return textureSample(t, s, v); }',
    ['2769'],
  ],
  [
    'a value that the function tests',
    "export function g<T>(v: T) { if (typeof v === 'number') { return abs(v); } return 0.0; }",
    [],
  ],
  [
    'a construction from its own field',
    `${BOX}export function g(): f32 { const s = new S(s.t); return abs(s.t); }`,
    ['7022', 'TS8035', '2448'],
  ],
  [
    'a narrowed field of a construction',
    `${BOX}export function g<T>(v: T) { const s = new S(v); if (typeof s.t === 'number') { return abs(s.t); } return 0.0; }`,
    [],
  ],
  ['a property of Math', 'export function g<T>(v: T) { const a = Math.PI(v); return 1.0; }', []],
  [
    'a member that Math does not have',
    'export function g<T>(v: T) { const a = Math.foo(v); return 1.0; }',
    ['2339'],
  ],
];

const INTERNAL = ['absU', 'arrayLength', 'textureLoadArray', 'pow'];

const TAKEN: readonly (readonly [string, string])[] = [
  ['a constraint', 'export function g<T extends vec2 | vec3>(v: T) { return normalize(v); }'],
  ['a generic function of the author', `${HOLD}export function g<T>(v: T): T { return h(v); }`],
  ['a builtin that takes any type', 'export function g<T>(v: T) { return array(v, v); }'],
  [
    'a function of the author with the name of a builtin',
    'export function sin<U>(u: U): U { return u; }\nexport function g<T>(v: T): T { return sin(v); }',
  ],
  [
    'a value that a guard of the author tests',
    'export function isNumber<U>(u: U): u is U & f32 { return true; }\n' +
      'export function g<T>(v: T) { const ok = isNumber(v); if (ok) { return abs(v); } return 0.0; }',
  ],
];

const WITH_ANOTHER: readonly (readonly [string, string, string, string])[] = [
  [
    'an outer call that takes the result',
    'function g<T>(v: T): f32 { return max(bool(v), 1.); }\nexport function k(x: f32): f32 { return g(x); }',
    'typeshade TS8036: max takes a number, or a vector of them; got bool.',
    'bool',
  ],
  [
    'a condition that takes the result',
    'function g<T>(v: T) { if (f32(v)) { return 1.; } return 0.; }\nexport function k(x: f32) { return g(x); }',
    'typeshade TS8003: if condition must be bool, got f32.',
    'f32',
  ],
  [
    'another argument of the wrong type',
    'function g<T>(v: T, b: bool) { return max(v, b); }\nexport function k(x: f32) { return g(x, true); }',
    'typeshade TS8036: max takes arguments of one type; the first is f32, this one bool.',
    'max',
  ],
];

const codes = (lines: readonly string[]): string[] =>
  lines.map((line) => line.slice(0, line.indexOf(':')).split(' ')[1]!);

describe('an argument of a builtin whose type parameter has no constraint (Rule 12.7)', () => {
  for (const [title, program, name] of REFUSED) {
    it(`is refused: ${title}`, () => {
      bothRefuse(shader(program), 'TS8003', none(name));
    });
  }

  it('is refused under a constraint that names no type', () => {
    bothRefuse(
      shader('export function g<T extends unknown>(v: T) { return sin(v); }'),
      'TS8003',
      'The constraint of "T", unknown, names no type, so "sin" does not take a value of it. ' +
        'Write a constraint that "sin" takes.',
    );
  });

  for (const [title, program, editorCodes] of LEFT_TO_THE_EDITOR) {
    it(`is left to the editor: ${title}`, () => {
      const { compiler, editor } = bothHalves(shader(program));
      expect(compiler.filter((line) => line.includes('so "'))).toEqual([]);
      expect(codes(editor).sort()).toEqual([...editorCodes].sort());
    });
  }

  for (const name of INTERNAL) {
    it(`leaves ${name}, which an author cannot call, to TS8004 alone`, () => {
      const { compiler, editor } = bothHalves(
        shader(`export function g<T>(v: T) { return ${name}(v); }`),
      );
      expect(codes(compiler)).toEqual(['TS8004']);
      expect(codes(editor)).toEqual(['TS8004']);
    });
  }

  for (const [title, program, other, name] of WITH_ANOTHER) {
    it(`keeps the other diagnostic: ${title}`, () => {
      const { compiler, editor } = bothHalves(shader(program));
      expect([...compiler].sort()).toEqual([other, told(name)].sort());
      expect([...editor].sort()).toEqual([other, told(name)].sort());
    });
  }

  it('keeps what the texture load says of a converted coordinate', () => {
    const { compiler, editor } = bothHalves(
      shader(
        'function g<T>(t: texture_2d<f32>, v: T) { return textureLoad(t, f32(v), 0); }\n' +
          'export function k(t: texture_2d<f32>, x: f32) { return g(t, x); }',
      ),
    );
    const coordinate =
      'typeshade TS8041: textureLoad on a texture_2d<f32> takes a vec2 coordinate; got f32.';
    expect(compiler).toEqual([coordinate, told('f32')]);
    expect(editor.filter((line) => line.startsWith('typeshade'))).toEqual([...compiler]);
    expect(codes(editor.filter((line) => line.startsWith('typescript')))).toEqual(['2769']);
  });

  it("keeps the editor's error of a call around the refused one", () => {
    const { compiler, editor } = bothHalves(
      shader(
        'function h(a: bool, b: f32): f32 { return b; }\n' +
          'export function g<T>(v: T) { return h(1.0, f32(v)); }',
      ),
    );
    expect(compiler).toEqual([told('f32')]);
    expect(codes(editor).sort()).toEqual(['2345', 'TS8003']);
  });

  it("keeps the editor's error of a call after the refused one", () => {
    const { compiler, editor } = bothHalves(
      shader(
        'function h(a: bool): f32 { return 1.0; }\n' +
          'export function g<T>(v: T) { const a = abs(v); return h(1.0); }',
      ),
    );
    expect(compiler).toEqual([told('abs')]);
    expect(codes(editor).sort()).toEqual(['2345', 'TS8003']);
  });

  it('leaves one diagnostic for a member read beside a builtin argument', () => {
    bothRefuse(
      shader('export function g<T>(v: T) { const a = v.x; const b = cos(v); return 1.0; }'),
      'TS8022',
      '"T" has no constraint, so a value of it has no "x". ' +
        'Write a constraint that has it, for example <T extends { x: f32 }>.',
    );
  });

  it('leaves one diagnostic for a circular constraint beside a builtin argument', () => {
    bothRefuse(
      shader('export function g<T extends T>(v: T) { return sin(v); }'),
      'TS8002',
      'Type parameter "T" extends itself: its constraint, T, leads back to "T". Write <T>.',
    );
  });

  for (const [title, program] of TAKEN) {
    it(`is taken: ${title}`, () => {
      bothTake(shader(program));
    });
  }
});

const FILES: Record<string, string> = {
  'lib.shade.ts':
    '"use typeshade";\nexport function twice<U extends f32>(u: U): f32 { return u * 2.0; }',
  'back.shade.ts': '"use typeshade";\nexport { twice as again } from "./lib.shade";',
  'plain.ts': 'export function sin(x: number) { return x; }\nexport const K = 3;',
};

const linked = { compile: { readDocument: (name: string) => FILES[name] } };

const sineOf = (imported: string): string =>
  `${imported}\nexport function g<T>(v: T) { return sin(v); }`;

const FAILED_IMPORTS: readonly (readonly [string, string])[] = [
  ['a module that is missing', sineOf('import { sin } from "./nope.shade";')],
  ['a name that the module does not export', sineOf('import { sin } from "./lib.shade";')],
  ['a default import', sineOf('import sin from "./lib.shade";')],
  ['a package that is not found', sineOf('import { sin } from "no-such-package";')],
  ['a function of a plain file', sineOf('import { sin } from "./plain";')],
  ['Math', 'import Math from "./nope.shade";\nexport function g<T>(v: T) { return Math.sin(v); }'],
  [
    'a namespace under the name Math',
    'import * as Math from "./nope.shade";\nexport function g<T>(v: T) { return Math.sin(v); }',
  ],
  [
    'a type name beside the T',
    'import { f32 } from "./nope.shade";\nexport function g<T>(v: T, x: f32) { return max(v, x); }',
  ],
];

describe('a builtin name that a refused import would have bound (Rule 12.4)', () => {
  for (const [title, program] of FAILED_IMPORTS) {
    it(`is not judged: ${title}`, () => {
      const { compiler, editor } = bothHalves(shader(program), linked);
      for (const lines of [compiler, editor]) {
        expect(codes(lines)).toContain('TS8072');
        expect(lines.filter((line) => line.includes('so "'))).toEqual([]);
      }
    });
  }

  it('is not judged without readDocument', () => {
    const { compiler } = bothHalves(shader(sineOf('import { sin } from "./lib.shade";')));
    expect(codes(compiler)).toEqual(['TS8072']);
  });

  for (const [title, imported] of [
    ['a named import', 'import { twice } from "./lib.shade";'],
    ['an import under another name', 'import { twice as two } from "./lib.shade";'],
    ['a name that is exported again', 'import { again } from "./back.shade";'],
    ['a constant of a plain file', 'import { K } from "./plain";'],
  ]) {
    it(`leaves a builtin refused beside ${title}`, () => {
      bothRefuse(shader(sineOf(imported!)), 'TS8003', none('sin'), linked);
    });
  }
});

const OUTER_OF_THE_SAME_NAME: readonly (readonly [string, string, string, string])[] = [
  [
    'a vector operation around the refused one',
    taking('return dot(dot(v, v), 1.);', 'vec3'),
    'TS8036: dot takes vectors; got f32.',
    'dot',
  ],
  [
    'a condition of the refused call',
    taking('return select(1., 2., select(v, v, true));', 'f32'),
    "TS8003: select condition must be bool or a vector of bools, got f32. The order is WGSL's: " +
      'select(falseValue, trueValue, cond).',
    'select',
  ],
];

describe('a call of the same name around a refused call', () => {
  for (const [title, program, other, name] of OUTER_OF_THE_SAME_NAME) {
    it(`keeps its own diagnostic: ${title}`, () => {
      const { compiler, editor } = bothHalves(shader(program));
      expect([...compiler].sort()).toEqual([`typeshade ${other}`, told(name)].sort());
      expect([...editor].sort()).toEqual([`typeshade ${other}`, told(name)].sort());
    });
  }
});

describe('a mistake of a number beside the T', () => {
  const EXPONENT = 'ldexp takes an i32 exponent; got f32.';

  it('waits for the constraint', () => {
    bothRefuse(shader(taking('return ldexp(v, 2.);', 'f32')), 'TS8003', none('ldexp'));
  });

  it('is told once T has one', () => {
    bothRefuse(
      shader(
        'function g<T extends f32>(v: T) { return ldexp(v, 2.); }\n' +
          'export function k(x: f32) { return g(x); }',
      ),
      'TS8036',
      EXPONENT,
    );
  });
});
