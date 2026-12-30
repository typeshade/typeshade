import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { agreesWithTypeScript, takesAsTypeScript } from '../../../../testing/typescript-value.js';
import { parseSourceFile } from '../../program/source-file.js';
import { freeNames } from './taken-names.js';
import type { ArrowFunction, Node } from 'typescript/ast';
import { isArrowFunction } from 'typescript/ast/is';
import type { FunctionArgument } from '../../function-values/made-function.js';

const program = (body: string, top = ''): string =>
  `"use typeshade";\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

const plus1000 = (name: string): string => `function ${name}(y: f32): f32 { return y + 1000.; }\n`;

const G = 'const g = (y: f32): f32 => y * 2.;\n';

type Form = readonly [name: string, want: number, body: string, top?: string];

const FORMS: readonly Form[] = [
  [
    'a module function named like the second local of one name (issue 2422)',
    1015,
    'let acc = 0.;\n{ const g = (y: f32): f32 => y * 2.; acc = g(x); }\n' +
      '{ const g = (y: f32): f32 => y * 3.; acc = acc + g(x); }\nreturn acc + h_g_1(x);',
    plus1000('h_g_1'),
  ],
  ['a module function named like the local', 1007.5, `${G}return g(x) + h_g(x);`, plus1000('h_g')],
  [
    'two module functions, of which one has the next name',
    2010,
    `${G}return g(x) + h_g(x) + h_g_1(x);`,
    plus1000('h_g') + plus1000('h_g_1'),
  ],
  [
    'a generic module function named like a generic local',
    1001,
    'const g = <T>(y: T): f32 => 1.;\nreturn g(x) + h_g(x);',
    'function h_g<T>(y: T): f32 { return 1000.; }',
  ],
  [
    'a module function named like a copy of a generic local',
    1005,
    'const g = <T>(y: T): T => y;\nreturn g(x) + h_g_f32(x);',
    plus1000('h_g_f32'),
  ],
  [
    'a module function named like an instance of a generic module function',
    1005,
    'return id(x) + id_f32(x);',
    `function id<T>(y: T): T { return y; }\n${plus1000('id_f32')}`,
  ],
  [
    'a local of a local, and a local whose name joins both',
    255,
    'const g = (y: f32): f32 => { const k = (z: f32): f32 => z * 2.; return k(y); };\n' +
      'const g_k = (y: f32): f32 => y * 100.;\nreturn g(x) + g_k(x);',
  ],
  [
    'the same two locals, generic',
    102.5,
    'const g = <T>(y: T): T => { const k = <T>(z: T): T => z; return k(y); };\n' +
      'const g_f32_k = <T>(y: T): f32 => 100.;\nreturn g(x) + g_f32_k(x);',
  ],
  [
    'a module function named like a local of a method',
    1012.5,
    'return new C(1.).k(x);',
    `class C { constructor(public a: f32) {}\nk(x: f32): f32 { ${G}return g(x) + C_k_g(x) + 5.; } }\n` +
      plus1000('C_k_g'),
  ],
  [
    'a function of a namespace named like a local of another',
    1007.5,
    'return N.f(x) + N.f_g(x);',
    `namespace N {\nexport function f(x: f32): f32 { ${G}return g(x); }\n` +
      'export function f_g(y: f32): f32 { return 1000. + y; }\n}',
  ],
  [
    'a local handed to a function',
    1004.5,
    `${G}return ap(g) + h_g(x);`,
    `function ap(f: (v: f32) => f32): f32 { return f(1.); }\n${plus1000('h_g')}`,
  ],
  [
    'a module function that takes a number named like such a local (issue 2792)',
    201.25,
    'const g = (y: number): f32 => f32(y) * 100.;\nreturn g(2.) + h_g(1.);',
    'function h_g(y: number): f32 { return f32(y) + 0.25; }',
  ],
  ['a local read as a value', 5, `${G}const q = x > 1. ? g : h_g;\nreturn q(x);`, plus1000('h_g')],
];

describe('the name the compiler gives a local function is one that nothing else has', () => {
  for (const [name, want, body, top] of FORMS) {
    it(name, () => {
      takesAsTypeScript(program(body, top), 'h', [2.5], want);
    });
  }

  const LOOP =
    'const g = (y: f32): f32 => {\nlet t = y;\n' +
    'for (let i = 0; i < 9; i++) { t = t * 1.5 + y; if (t > 100.) { return 3.; } }\nreturn t;\n};\n' +
    'const s = g(uv.x) + g(uv.y);\n';
  const DECLARED: readonly (readonly [string, string, string])[] = [
    ['const', 'const fs_g: vec3 = vec3(1., 2., 3.);', 'return vec4(fs_g, s);'],
    ['module variable', 'let fs_g: f32 = 1.;', 'fs_g = s;\nreturn vec4(fs_g);'],
    ['binding', 'declare const fs_g: uniform<vec4>;', 'return fs_g * s;'],
    ['override', 'declare const fs_g: override<f32>;', 'return vec4(fs_g * s);'],
    [
      'class',
      'class fs_g { constructor(public a: f32) {} }',
      'const v = new fs_g(s);\nreturn vec4(v.a);',
    ],
  ];
  for (const [kind, top, end] of DECLARED) {
    it(`keeps a ${kind} of that name, and names the function anew in the WGSL`, () => {
      const { result } = bothTake(
        `"use typeshade";\n${top}\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n${LOOP}${end}\n}\n`,
      );
      expect(result.wgsl).toContain('fn fs_g_1(');
      expect(result.wgsl).not.toContain('fn fs_g(');
      expect(result.module!.funcs.map((f) => f.name)).toContain('fs_g_1');
    });
  }

  const HELD = {
    'of written types': '(y: f32): f32 => y',
    'that takes a number': '(y: number): f32 => f32(y)',
    generic: '<T>(y: T): f32 => 1.',
    'that takes a function': '(k: (y: f32) => f32): f32 => k(1.)',
  };
  const DECLARED_BESIDE = {
    'a function': plus1000('N_f'),
    'a function that takes a number': 'function N_f(y: number): f32 { return f32(y) + 1000.; }',
    'a generic function': 'function N_f<T>(y: T): f32 { return 1000.; }',
    'a held function that takes a number': 'const N_f = (y: number): f32 => f32(y) + 1000.;',
  };
  for (const [kind, held] of Object.entries(HELD)) {
    for (const [other, declared] of Object.entries(DECLARED_BESIDE)) {
      it(`reads a held function of a namespace ${kind}, beside ${other} (issue 2731)`, () => {
        const argument = kind === 'that takes a function' ? '(y) => y' : '1.';
        const want = other === 'a generic function' ? 1001 : 1002;
        takesAsTypeScript(
          program(
            `return N.f(${argument}) + N_f(1.);`,
            `namespace N { export const f = ${held}; }\n${declared}`,
          ),
          'h',
          [2.5],
          want,
        );
      });
    }
  }

  it('reads both through a name that holds a call', () => {
    takesAsTypeScript(
      program(
        'const q = N_f(1.);\nreturn q + N.f(1.);',
        `namespace N { export const f = (y: f32): f32 => y; }\n${plus1000('N_f')}`,
      ),
      'h',
      [2.5],
      1002,
    );
  });

  const TAKES = '(g: (p: f32) => f32, y: f32): f32';
  const ONE_TAKES: readonly (readonly [string, string, string, string, number])[] = [
    [
      'the function of the file',
      `namespace N { export const f = (y: f32): f32 => y; }\nfunction N_f${TAKES} { return g(y); }`,
      'N_f((e) => e * 2., 1.)',
      'N.f(1.)',
      3,
    ],
    [
      'the member',
      `namespace N { export const f = ${TAKES} => g(y); }\n${plus1000('N_f')}`,
      'N.f((e) => e * 2., 1.)',
      'N_f(1.)',
      1003,
    ],
    [
      'the function beside a static field',
      `class N { x = 1.; static f = (y: f32): f32 => y; }\nfunction N_f${TAKES} { return g(y); }`,
      'N_f((e) => e * 2., 1.)',
      'N.f(1.)',
      3,
    ],
  ];
  for (const [which, top, first, second, want] of ONE_TAKES) {
    it(`reads both where ${which} takes a function`, () => {
      const source = program(`let q = ${first};\nq += ${second};\nreturn q;`, top);
      takesAsTypeScript(source, 'h', [2.5], want);
    });
  }

  it('reads a call of a static method beside a held function of its joined name', () => {
    const top =
      'class P { static m(y: f32): f32 { return y; } v: f32 = 0.; }\n' +
      'const P_m = (f: (p: f32) => f32, y: f32): f32 => f(y);';
    takesAsTypeScript(program('let s = P.m(x);\ns += 1.;\nreturn s;', top), 'h', [2.5], 3.5);
  });

  it('reads the first of two held functions, one of a namespace', () => {
    const plain = 'namespace N { export const g = (y: f32): f32 => y; }';
    const takes = `const N_g = ${TAKES} => g(y);`;
    for (const top of [`${plain}\n${takes}`, `${takes}\n${plain}`]) {
      takesAsTypeScript(program('let s = N.g(x);\ns += 1.;\nreturn s;', top), 'h', [2.5], 3.5);
    }
  });

  it('reads a call of a static field beside a held function of its joined name', () => {
    const plain = 'class N { x = 1.; static g = (y: f32): f32 => y; }';
    const takes = `const N_g = ${TAKES} => g(y);`;
    for (const top of [`${plain}\n${takes}`, `${takes}\n${plain}`]) {
      takesAsTypeScript(program('let s = N.g(x);\ns += 1.;\nreturn s;', top), 'h', [2.5], 3.5);
    }
  });

  it('gives no author the generated name to call', () => {
    bothRefuse(
      program(`${G}return g(x) + h_g(x);`),
      'TS8004',
      'Unknown function "h_g". Declare it in this file, or import it from another shader module.',
    );
  });

  it('keeps the name of a local that nothing else has', () => {
    const { result } = bothTake(program(`${G}return g(x) + g(1.);`));
    expect(result.module!.funcs.map((f) => f.name).sort()).toEqual(['h', 'h_g']);
  });
});

describe('the name of a copy that has no part of its own', () => {
  it('is the name of the function, which no other function takes', () => {
    const { result } = bothTake(
      program(
        'const g = mk(x + 1.);\nreturn w(g, x);',
        'type F = (y: f32) => f32;\nfunction mk(k: f32): F { return (y: f32) => y * k; }\n' +
          'function w(g: F, y: f32): f32 { return g(y); }',
      ),
      { allowedWarnings: [NO_LIBRARY_WARNING] },
    );
    expect(result.module!.funcs.map((f) => f.name)).toContain('w');
  });
});

describe('the name of a made function over the passes of one compile (#3485, #3535)', () => {
  const passes = (): ((...taken: string[]) => (key: string) => string) => {
    const file = parseSourceFile('a.ts', '"use typeshade";');
    return (...taken) => {
      const { builtName } = freeNames(file, (name) => taken.includes(name));
      return (key) => builtName(key, 'a');
    };
  };

  it('stays with its key when another key is built first', () => {
    const pass = passes();
    expect(pass()('one')).toBe('a');
    const second = pass();
    expect([second('two'), second('one')]).toEqual(['a_1', 'a']);
  });

  it('stays with its key when a shorter name becomes free', () => {
    const pass = passes();
    expect(pass('a')('one')).toBe('a_1');
    expect(pass()('one')).toBe('a_1');
  });

  it('changes when something else has it now, and no other key gets the old one', () => {
    const pass = passes();
    expect(pass()('one')).toBe('a');
    expect(pass('a')('one')).toBe('a_1');
    expect(pass()('two')).toBe('a_2');
  });

  it('stays with a lifted function when another one is lifted first', () => {
    const file = parseSourceFile('a.ts', '"use typeshade"; const g = [() => 1., () => 2.];');
    const arrows: ArrowFunction[] = [];
    const find = (n: Node): void => {
      if (isArrowFunction(n)) arrows.push(n);
      n.forEachChild(find);
    };
    find(file);
    const [one, two] = [arrows[0]!, arrows[1]!];
    const wrapper = (site: ArrowFunction, ...parameters: readonly string[]): FunctionArgument => ({
      kind: 'made-function',
      site,
      parameters,
      reads: [],
      value: () => undefined,
    });
    type Lift = readonly [owner: string, node: FunctionArgument, hint: string];
    const all: readonly Lift[] = [
      ['f', one, 'g_h'],
      ['f', two, 'g_h'],
      ['f', wrapper(one), 'g_h'],
      ['f', wrapper(one, 'a'), 'g_h'],
      ['f', wrapper(two, 'a'), 'g_h'],
      ['f_g', one, 'h'],
    ];
    const names = (lifts: readonly Lift[]): string[] => {
      const { liftedName } = freeNames(file, () => false);
      return lifts.map(([owner, node, hint]) => liftedName({ name: owner }, node, hint));
    };
    const first = names(all);
    expect(first).toEqual(['f_g_h', ...[1, 2, 3, 4, 5].map((n) => `f_g_h_${String(n)}`)]);
    expect(names([...all].reverse())).toEqual([...first].reverse());
    const others: readonly Lift[] = [
      ['f', one, 'k'],
      ['h', one, 'g_h'],
    ];
    expect(names([...others, ...all])).toEqual(['f_k', 'h_g_h', ...first]);
  });

  it('stays with a copy when another copy of the same parts is made first', () => {
    const file = parseSourceFile('a.ts', '"use typeshade";');
    const copy = (...keys: readonly string[]): string[] => {
      const { copiedName } = freeNames(file, () => false);
      return keys.map((key) => copiedName(key, ['f', '', 'g']));
    };
    expect(copy('one', 'two')).toEqual(['f_g', 'f_g_1']);
    expect(copy('two', 'one')).toEqual(['f_g_1', 'f_g']);
    const { copiedName } = freeNames(file, () => false);
    expect(copiedName('one', ['f', 'i32', 'g'])).toBe('f_i32_g');
  });

  it('stays with a local function when another declaration comes first', () => {
    const file = parseSourceFile('a.ts', '"use typeshade"; const g = 1.; const h = 2.;');
    const [, one, two] = file.statements;
    const name = (...decls: readonly (readonly [string, Node])[]): string[] => {
      const { localName } = freeNames(file, () => false);
      return decls.map(([owner, decl]) => localName(owner, decl, 'f_g'));
    };
    expect(name(['f', one!], ['f', two!], ['h', one!])).toEqual(['f_g', 'f_g_1', 'f_g_2']);
    expect(name(['h', one!], ['f', two!], ['f', one!])).toEqual(['f_g_2', 'f_g_1', 'f_g']);
  });

  it('is not a name that its asker bars, also when it had that name', () => {
    const { builtName } = freeNames(parseSourceFile('a.ts', '"use typeshade";'), () => false);
    expect(builtName('one', 'a')).toBe('a');
    expect(builtName('one', 'a', (name) => name === 'a')).toBe('a_1');
  });

  it('is not the name of a function that the author wrote', () => {
    agreesWithTypeScript(
      'const p: P = { k: 1. }; const b = nine; const a = two; const c: T3 = m > 1. ? a : b; ' +
        'const e: T4 = c; return e(p, 1., 1., 1.) + same_value(m) + fewer_value(m);',
      `interface P { k: f32 }
type T3 = (p: P, i: f32, j: f32) => f32;
type T4 = (p: P, i: f32, j: f32, l: f32) => f32;
let m = 0.;
function nine(p: P): f32 { p.k = 9.; return p.k; }
function two(p: P): f32 { p.k = 2.; return p.k; }
function same_value(x: f32): f32 { let s = x; for (let i = 0; i < 3; i++) { s += 100.; } return s; }
function fewer_value(x: f32): f32 { return x + 1000.; }`,
    );
  });
});
