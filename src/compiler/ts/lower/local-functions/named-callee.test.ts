// Verifies: Rule 8.17, Rule 8.18
import { describe, it } from 'bun:test';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

const HIDDEN = 'function g(y: f32): f32 { return 13.; }\n';
const NAMED = 'function k(y: f32): f32 { return y; }\n';
const TAKES = 'function ap(f: (p: f32) => f32, y: f32): f32 { return f(y); }\n';
const HELD = 'const g: (y: f32) => f32 = k;';

type Form = readonly [name: string, want: number, top: string, body: string];

const FORMS: readonly Form[] = [
  ['a function', 41, HIDDEN + TAKES, `${HELD} return ap(g, 41.);`],
  [
    'a method',
    41,
    `${HIDDEN}class C { v: f32 = 1.; m(f: (p: f32) => f32): f32 { return f(41.); } }\n`,
    `${HELD} return new C().m(g);`,
  ],
  ['map', 5, HIDDEN, `${HELD} const xs: array<f32, 2> = [x, 1.]; return xs.map(g)[0];`],
  [
    'reduce',
    7,
    'function g(a: f32, y: f32): f32 { return 13.; }\nfunction s(a: f32, y: f32): f32 { return a + y; }\n',
    'const g: (a: f32, y: f32) => f32 = s; const xs: array<f32, 2> = [x, 1.]; return xs.reduce(g, 1.);',
  ],
  [
    'a function, beside a generic function of the file',
    41,
    `function g<T>(y: T): f32 { return 13.; }\n${TAKES}`,
    `${HELD} return ap(g, 41.);`,
  ],
  [
    'a function, from a block inside the scope of a local function',
    41,
    TAKES,
    `const g = (y: f32): f32 => 13.; let r = g(1.); { ${HELD} r = ap(g, 41.); } return r;`,
  ],
  [
    'a function, where a local function of a block hides the variable',
    13,
    TAKES,
    `${HELD} let r = g(1.); { const g = (y: f32): f32 => 13.; r = ap(g, 41.); } return r;`,
  ],
  [
    'a function, beside a namespace function and a constant of one emitted name',
    1341,
    `namespace N { export function g(y: f32): f32 { return 13.; } }\nconst N_g: f32 = 53.;\n${TAKES}`,
    'const N_g: (y: f32) => f32 = k; return ap(N_g, 41.) + N.g(1.) * 100.;',
  ],
  [
    'a function of its namespace by the name of a held function, beside a module value of its emitted name',
    45,
    `namespace N { export const g = (y: number): f32 => f32(y); export function f(): f32 { return ap(g) + g(1.); } }
function ap(f: (p: f32) => f32): f32 { return f(41.); }
let N_g: f32 = 2.;
`,
    'N_g = 3.; return N.f() + N_g;',
  ],
  [
    'map by the name of a held function of the namespace, beside such a value',
    6,
    `namespace N { export const g = (y: f32): f32 => y; export function f(x: f32): f32 { const xs: array<f32, 2> = [x, 1.]; const q: (y: f32) => f32 = g; return xs.map(g)[0] * q(1.); } }
const N_g: f32 = 1.;
`,
    'return N.f(x) + N_g;',
  ],
];

describe('a variable that holds a function, not the function of the file that it hides', () => {
  for (const [name, want, top, body] of FORMS) {
    it(`is handed over to ${name}`, () => {
      const source = `"use typeshade";\n${NAMED}${top}export function h(x: f32): f32 { ${body} }\n`;
      takesAsTypeScript(source, 'h', [5], want);
    });
  }
});
