import { describe, it } from 'bun:test';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

const N = 'let n: f32 = 0.;\n';
const AP = 'function ap(f: (a: f32) => f32): f32 { return f(1.) + n * 10.; }\n';
const HOST = 'export function h(x: f32): f32 { n = 5.; return g(x); }\n';

const FORMS: readonly (readonly [name: string, want: number, source: string])[] = [
  [
    'a parameter, handed in an arrow function',
    54,
    `${N}${AP}function g(n: f32): f32 { return ap((a) => a + n); }\n${HOST}`,
  ],
  [
    'a parameter, handed in a named local function',
    54,
    `${N}${AP}function g(n: f32): f32 { const k = (a: f32): f32 => a + n; return ap(k); }\n${HOST}`,
  ],
  [
    'a parameter, handed in a function value',
    54,
    `${N}${AP}function g(n: f32): f32 { const k = (a: f32): f32 => a + n; let v = k; return ap(v); }\n${HOST}`,
  ],
  [
    'a variable that the arrow function writes, in a callee that writes the module variable',
    464,
    `${N}function ap(f: (a: f32) => f32): f32 { n += 1.; return f(1.) + n * 10.; }
function g(x: f32): f32 { let n = x; const r = ap((a) => { n += a; return n; }); return r + n * 100.; }
${HOST}`,
  ],
  [
    'a parameter, through a function that hands it on',
    63,
    `${N}function deep(f: (a: f32) => f32): f32 { return f(n); }
function ap(f: (a: f32) => f32): f32 { return deep((q) => f(q) + n) + n * 10.; }
function g(n: f32): f32 { return ap((a) => a + n); }
${HOST}`,
  ],
  [
    'a parameter, in a static method',
    54,
    `${N}class C { static ap(f: (a: f32) => f32): f32 { return f(1.) + n * 10.; } }
function g(n: f32): f32 { return C.ap((a) => a + n); }
${HOST}`,
  ],
  [
    'a parameter, beside a module array of its name',
    24,
    `const n: array<f32, 2> = [1., 2.];
function ap(f: (a: f32) => f32, i: i32): f32 { return f(1.) + n[i] * 10.; }
function g(n: f32): f32 { return ap((a) => a + n, 1); }
export function h(x: f32): f32 { return g(x); }
`,
  ],
  [
    'a parameter, beside a function of its name',
    24,
    `function n(a: f32): f32 { return a * 2.; }
function ap(f: (a: f32) => f32): f32 { return f(1.) + n(10.); }
function g(n: f32): f32 { return ap((a) => a + n); }
export function h(x: f32): f32 { return g(x); }
`,
  ],
];

describe('a captured variable does not hide a module name where its function is handed (#2908, Rule 3.2)', () => {
  for (const [name, want, source] of FORMS)
    it(name, () => {
      takesAsTypeScript(`"use typeshade";\n${source}`, 'h', [3], want);
    });
});
