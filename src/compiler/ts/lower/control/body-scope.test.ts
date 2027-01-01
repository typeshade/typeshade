// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

const BODIES: Readonly<Record<string, (inner: string) => string>> = {
  'a while': (inner) => `let c = 0; while (c < 2) { c++; ${inner} }`,
  'a while with a break': (inner) =>
    `let c = 0; while (c < 4) { c++; if (c > 2) { break; } ${inner} }`,
  'a for': (inner) => `for (let i = 0; i < 2; i++) { ${inner} }`,
  'a for with an open bound': (inner) => `for (let i = 0; f32(i) < x * 2.; i++) { ${inner} }`,
  'a for...of': (inner) => `for (const e of ls) { ${inner} }`,
  'a for inside a while': (inner) =>
    `let c = 0; while (c < 1) { c++; for (let i = 0; i < 2; i++) { ${inner} } }`,
  'an if': (inner) => `if (x > 0.) { ${inner} }`,
  'an else': (inner) => `if (x < 0.) { s += 1.; } else { ${inner} }`,
  'a block': (inner) => `{ ${inner} }`,
  'a switch case': (inner) => `switch (i32(x)) { case 1: { ${inner} break; } default: s += 1.; }`,
};
const RUNS: Readonly<Record<string, number>> = {
  'an if': 1,
  'an else': 1,
  'a block': 1,
  'a switch case': 1,
};

const program = (module: string, local: string, body: string, parameter = 'z: f32'): string =>
  `"use typeshade";
function twice(v: f32): f32 { return v * 2.; }
${module}
function g(x: f32, ${parameter}): f32 {
  const ls: array<f32, 2> = [1., 2.];
  let s = 0.;
  ${local}
  ${body}
  return s * 100. + READ;
}
export function f(x: f32): f32 { return g(x, 5.); }
`;

const OUTER: Readonly<
  Record<string, { module?: string; local?: string; parameter?: string; read?: string }>
> = {
  'a module variable': { module: 'let k: f32 = 5.;', local: 'k = 5.;' },
  'a module constant': { module: 'const k: f32 = 5.;' },
  'a parameter': { parameter: 'k: f32' },
  'a local let': { local: 'let k = 5.;' },
  'a local const': { local: 'const k = 5.;' },
  'a local function': { local: 'const k = (v: f32): f32 => v + 4.;', read: 'k(1.)' },
  'a function of the file': { module: 'function k(v: f32): f32 { return v + 4.; }', read: 'k(1.)' },
};

const INNER: Readonly<Record<string, readonly [string, number]>> = {
  'a let': ['let k = 9.; s += k;', 9],
  'a let that it writes': ['let k = 9.; k += 1.; s += k;', 10],
  'a const': ['const k = x + 8.; s += k;', 9],
  'a function': ['const k = twice; s += k(3.);', 6],
  'a pattern': ['const [k, m] = [4., 6.]; s += k + m;', 10],
};

const gives = (outer: string, body: string, inner: string, runs = RUNS[body] ?? 2): void => {
  const at = OUTER[outer]!;
  const [lines, each] = INNER[inner]!;
  const source = program(
    at.module ?? '',
    at.local ?? '',
    BODIES[body]!(lines),
    at.parameter,
  ).replace('READ', at.read ?? 'k');
  takesAsTypeScript(source, 'f', [1], runs * each * 100 + 5);
};

describe('a name of a body ends with the body', () => {
  for (const body of Object.keys(BODIES)) {
    it(`in ${body}`, () => {
      gives('a module variable', body, 'a let');
      gives('a local const', body, 'a const');
    });
  }

  for (const outer of Object.keys(OUTER)) {
    it(`and the read after a while names ${outer}`, () => {
      for (const inner of Object.keys(INNER)) gives(outer, 'a while', inner);
    });
  }

  it('so two loops can each declare it', () => {
    takesAsTypeScript(
      `"use typeshade";
export function f(x: f32): f32 {
  let c = 0;
  let t = x;
  while (c < 2) { const k = t * 2.; t += k; c++; }
  while (c < 4) { const k = t * 3.; t += k; c++; }
  return t;
}
`,
      'f',
      [1],
      144,
    );
  });

  it('and the block of a loop can declare the name of its counter or element', () => {
    const over = (head: string, inner: string): string =>
      `"use typeshade";
export function f(x: f32): f32 {
  const ls: array<f32, 2> = [1., 2.];
  let s = x;
  ${head} { ${inner} }
  return s;
}
`;
    takesAsTypeScript(over('for (let i = 0; i < 2; i++)', 'const i = 5.; s += i;'), 'f', [0], 10);
    takesAsTypeScript(
      over('for (let i = 0; i < 2; i++)', 'let i = 5.; i += 1.; s += i;'),
      'f',
      [0],
      12,
    );
    takesAsTypeScript(over('for (const e of ls)', 'const e = 5.; s += e;'), 'f', [0], 10);
    takesAsTypeScript(
      over('for (let i = 0.; i < 2.; i += 1.)', 'const i = 7.; s += i;'),
      'f',
      [0],
      14,
    );
  });
});
