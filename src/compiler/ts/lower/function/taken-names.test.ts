import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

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

  it('still refuses two declarations of the file that share a name the author wrote', () => {
    bothRefuse(
      program(
        'return N.f(x) + N_f(x);',
        `namespace N { export const f = (y: f32): f32 => y; }\n${plus1000('N_f')}`,
      ),
      'TS8023',
      '"N_f" is both a function of this module and the emitted name of the local "f"; rename one of them.',
    );
  });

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
      it(`refuses a held function of a namespace ${kind}, beside ${other} (issue 2731)`, () => {
        const argument = kind === 'that takes a function' ? '(y) => y' : '1.';
        const local = declared.startsWith('const') ? 'N_f' : 'f';
        bothRefuse(
          program(
            `return N.f(${argument}) + N_f(1.);`,
            `namespace N { export const f = ${held}; }\n${declared}`,
          ),
          'TS8023',
          `"N_f" is both a function of this module and the emitted name of the local "${local}"; ` +
            'rename one of them.',
        );
      });
    }
  }

  it('says nothing more of a name that reads the function that has the name', () => {
    bothRefuse(
      program(
        'const q = N_f(1.);\nreturn q + N.f(1.);',
        `namespace N { export const f = (y: f32): f32 => y; }\n${plus1000('N_f')}`,
      ),
      'TS8023',
      '"N_f" is both a function of this module and the emitted name of the local "f"; rename one of them.',
    );
  });

  it('says nothing more of a variable that holds a call of one of the two, where one takes a function', () => {
    const takes = '(g: (p: f32) => f32, y: f32): f32';
    for (const [top, first, second] of [
      [
        `namespace N { export const f = (y: f32): f32 => y; }\nfunction N_f${takes} { return g(y); }`,
        'N_f((e) => e * 2., 1.)',
        'N.f(1.)',
      ],
      [
        `namespace N { export const f = ${takes} => g(y); }\n${plus1000('N_f')}`,
        'N.f((e) => e * 2., 1.)',
        'N_f(1.)',
      ],
    ] as const) {
      bothRefuse(
        program(`let q = ${first};\nq += ${second};\nreturn q;`, top),
        'TS8023',
        '"N_f" is both a function of this module and the emitted name of the local "f"; rename one of them.',
      );
    }
  });

  it('says nothing more of a variable that holds a call of a static method, beside a held function', () => {
    bothRefuse(
      program(
        'let s = P.m(x);\ns += 1.;\nreturn s;',
        'class P { static m(y: f32): f32 { return y; } v: f32 = 0.; }\n' +
          'const P_m = (f: (p: f32) => f32, y: f32): f32 => f(y);',
      ),
      'TS8023',
      '"P_m" is both a function of this module and the emitted name of the local "P_m"; rename one of them.',
    );
  });

  it('says nothing more of a variable that holds a call of the first of two held functions', () => {
    const plain = 'namespace N { export const g = (y: f32): f32 => y; }';
    const takes = 'const N_g = (f: (p: f32) => f32, y: f32): f32 => f(y);';
    for (const [top, local] of [
      [`${plain}\n${takes}`, 'N_g'],
      [`${takes}\n${plain}`, 'g'],
    ] as const) {
      bothRefuse(
        program('let s = N.g(x);\ns += 1.;\nreturn s;', top),
        'TS8023',
        `"N_g" is both a function of this module and the emitted name of the local "${local}"; rename one of them.`,
      );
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
