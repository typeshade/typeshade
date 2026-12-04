import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';

const OUT = 'declare const out: storage<array<f32, 64>, "read_write">;';
const GRID = 'array<array<f32, 1000>, 1000>';
const BIG = 'array<array<f32, 300>, 300>';

const kernel = (body: string, decls = ''): string =>
  `"use typeshade";\n${decls}\n${OUT}\n@compute([64]) export function k(g: builtin<"global_invocation_id">): void { ${body} }\n`;

const fragment = (body: string, decls = ''): string =>
  `"use typeshade";\n${decls}\n@fragment export function fs(): vec4<f32> { ${body} }\n`;

const storageAssign = (type: string): string =>
  `"use typeshade";\ninterface C { a: ${type}; }\ndeclare const s: storage<C, "read_write">;\n@compute([1]) export function k(): void { s.a = ${type}(); }\n`;

const glslLength = (source: string): number => {
  const { glsl } = bothTake(source).result;
  return glsl!.vertex.length + glsl!.fragment.length;
};

const TOO_LARGE = 'a list outside storage holds at most 65535';

describe('the three forms of #1860 at one million elements', () => {
  const field = `class C { a: array<f32, 1000000>; constructor() {} }`;
  const refused = {
    'a class field': kernel('const c = new C(); out[g.x] = c.a[g.x];', field),
    'a local': kernel('const a = array<f32, 1000000>(); out[g.x] = a[g.x];'),
    'a class in storage': `"use typeshade";\n${field}\ndeclare const s: storage<C, "read_write">;\n@compute([64]) export function k(g: builtin<"global_invocation_id">): void { s.a[g.x] = 1.; }\n`,
  };

  it.each(Object.entries(refused))('refuses %s with TS8002 in both halves', (_form, source) => {
    const halves = bothHalves(source);
    expect(halves.compiler.length).toBeGreaterThan(0);
    for (const line of halves.compiler)
      expect(line).toMatch(new RegExp(`^typeshade TS8002: .*${TOO_LARGE}`));
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('writes the assignment to a storage field as a loop, whatever the length', () => {
    const wgsl = bothTake(storageAssign('array<f32, 1000000>')).result.wgsl!;
    expect(wgsl).toContain('for (var _rep: u32 = 0u;');
    expect(wgsl).not.toContain('0.0, 0.0');
    expect(wgsl.length).toBeLessThan(500);
  });

  it('writes the assignment of a nested zero as a loop over the outer length', () => {
    const wgsl = bothTake(storageAssign(GRID)).result.wgsl!;
    expect(wgsl).toContain('for (var _rep: u32 = 0u;');
    expect(wgsl.length).toBeLessThan(8000);
  });
});

describe('the zero value of a nested or wide array writes its element once', () => {
  it('writes a local nested zero as one row and one list of references to it', () => {
    const { wgsl } = bothTake(kernel(`const a = ${GRID}(); out[g.x] = a[g.x][3];`)).result;
    expect(wgsl!.match(/array<f32, 1000>\(0\.0/g)).toHaveLength(1);
    expect(wgsl!.length).toBeLessThan(12298);
  });

  it('writes a wide element once', () => {
    const source = kernel('const a = array<vec4<f32>, 65535>(); out[g.x] = a[g.x].x;');
    const { wgsl } = bothTake(source).result;
    expect(wgsl!.match(/vec4<f32>\(0\.0, 0\.0, 0\.0, 0\.0\)/g)).toHaveLength(1);
    expect(wgsl!.length).toBeLessThan(459025);
  });

  it('writes a module variable without an initializer', () => {
    const { wgsl } = bothTake(
      fragment('return vec4(Z[1][2], 0., 0., 1.);', `let Z = ${GRID}();`),
    ).result;
    expect(wgsl).toContain(`var<private> Z: array<array<f32, 1000>, 1000>;`);
    expect(wgsl!.length).toBeLessThan(400);
  });

  it('keeps the list of a flat zero below the limit', () => {
    const { wgsl } = bothTake(kernel('const a = array<f32, 65535>(); out[g.x] = a[g.x];')).result;
    expect(wgsl).toContain('array<f32, 65535>(0.0, 0.0, 0.0,');
  });
});

describe('the GLSL text is no larger than before the zero value was settled in the front end (C1)', () => {
  const nested = fragment('const a = ' + GRID + '(); return vec4(a[1][2], 0., 0., 1.);');
  const programs: Record<string, [string, number]> = {
    'a local nested zero': [nested, 12292],
    'a local zero of vec4': [fragment('const a = array<vec4<f32>, 65535>(); return a[3];'), 459007],
    'a class field of vec4': [
      fragment(
        'const c = new C(); return c.a[3];',
        'class C { a: array<vec4<f32>, 20000>; constructor() {} }',
      ),
      140268,
    ],
    'a class field nested': [
      fragment(
        'const c = new C(); return vec4(c.a[1][2], 0., 0., 1.);',
        `class C { a: ${GRID}; constructor() {} }`,
      ),
      12298,
    ],
    'a nested zero passed to a helper': [
      fragment(
        `return vec4(h(${GRID}()), 0., 0., 1.);`,
        `function h(a: ${GRID}): f32 { return a[1][2]; }`,
      ),
      12265,
    ],
    'a zero of three levels': [
      fragment(
        'const a = array<array<array<f32, 100>, 100>, 100>(); return vec4(a[1][2][3], 0., 0., 1.);',
      ),
      2242,
    ],
    'a class of two fields': [
      fragment(
        'const c = new C(); return vec4(c.a[1][2] + c.b[3].x, 0., 0., 1.);',
        `class C { a: ${GRID}; b: array<vec4<f32>, 30000>; constructor() {} }`,
      ),
      222387,
    ],
    'a zero of structs': [
      fragment(
        'const a = array<S, 30000>(); return vec4(a[1].p.x, 0., 0., 1.);',
        'interface S { p: vec4<f32>; q: f32; }',
      ),
      210321,
    ],
    'a zero of matrices': [
      fragment('const a = array<mat4x4<f32>, 5000>(); return a[1][2];'),
      35312,
    ],
    'a module variable nested': [
      fragment('return vec4(Z[1][2], 0., 0., 1.);', `let Z = ${GRID}();`),
      10026296,
    ],
    'a module variable of vec4': [
      fragment('return Z[1];', 'let Z = array<vec4<f32>, 20000>();'),
      1040248,
    ],
    'a module const of vec4': [
      fragment('return Z[1];', 'const Z = array<vec4<f32>, 20000>();'),
      1040260,
    ],
    'a flat zero at the limit': [
      fragment('const a = array<f32, 65535>(); return vec4(a[3], 0., 0., 1.);'),
      327919,
    ],
  };

  it.each(Object.entries(programs))('%s', (_name, [source, before]) => {
    expect(glslLength(source)).toBeLessThanOrEqual(before);
  });

  it('does not print a zero-argument array constructor, which GLSL ES 3.00 has none of', () => {
    const { glsl } = bothTake(nested).result;
    expect(glsl!.fragment).not.toMatch(/\]\(\)/);
  });
});

describe('the text is no larger than before in the shapes where a binding meets a loop, a branch or a call (C1)', () => {
  const BIG_ZERO = 'array<array<f32, 300>, 300>';
  const SMALL_ZERO = 'array<array<f32, 260>, 260>';
  const U = 'declare const n: uniform<i32>;';
  const helper = `function h(a: ${BIG_ZERO}): f32 { return a[1][2] + 3.; }`;
  const loop = (body: string, decls = U): string =>
    fragment(
      `let s = 0.; for (let i = 0; i < n; i++) { ${body} } return vec4(s, 0., 0., 1.);`,
      decls,
    );
  const shapes: Record<string, [string, number, number]> = {
    'a nested zero in a loop body with a run-time bound': [
      loop(`const a = ${GRID}(); s += a[i][i] + 1.;`),
      12351,
      12493,
    ],
    'a 300 by 300 zero in a loop body': [
      loop(`const a = ${BIG_ZERO}(); s += a[i][i] + 1.;`),
      3945,
      4087,
    ],
    'a zero in an unrolled loop': [
      fragment(
        `let s = 0.; for (let i = 0; i < 3; i++) { const a = ${BIG_ZERO}(); s += a[i][i] + 1.; } return vec4(s, 0., 0., 1.);`,
      ),
      3927,
      4011,
    ],
    'a zero in each branch of a ternary passed to a helper': [
      fragment(
        `let k = 3.; const r = k > 2. ? h(${BIG_ZERO}()) : h(${BIG_ZERO}()) + 1.; return vec4(r, 0., 0., 1.);`,
        helper,
      ),
      3870,
      3963,
    ],
    'a zero in each condition of an else-if chain in a loop': [
      loop(
        `if (h(${BIG_ZERO}()) > 100.) { s += 1.; } else if (h(${BIG_ZERO}()) > 2.) { s += 2.; }`,
        U + helper,
      ),
      4003,
      4164,
    ],
    'a zero in a recursive function': [
      fragment(
        'return vec4(r(3), 0., 0., 1.);',
        `function r(d: i32): f32 { const a = ${SMALL_ZERO}(); if (d <= 0) { return a[1][2]; } return r(d - 1) + a[2][2]; }`,
      ),
      344212,
      87344390,
    ],
    'a zero in a while loop': [
      fragment(
        `let s = 0.; let i = 0; while (i < n) { const a = ${BIG_ZERO}(); s += a[i][i]; i++; } return vec4(s, 0., 0., 1.);`,
        U,
      ),
      3975,
      4112,
    ],
    'a helper that holds a zero, called from a loop': [
      loop(
        's += g(i);',
        U + `function g(i: i32): f32 { const a = ${BIG_ZERO}(); return a[i][i]; }`,
      ),
      3970,
      4114,
    ],
    'a zero passed as an argument in a loop': [
      loop(`s += h(${BIG_ZERO}());`, U + helper),
      3901,
      4060,
    ],
    'a class with an array field built in a loop': [
      loop(
        'const c = new C(); s += c.a[i][i];',
        U + `class C { a: ${BIG_ZERO}; constructor() {} }`,
      ),
      3991,
      4085,
    ],
    'two zeros of one type in one statement': [
      fragment(
        `const r = h(${BIG_ZERO}()) + h(${BIG_ZERO}()); return vec4(r, 0., 0., 1.);`,
        helper,
      ),
      3818,
      3917,
    ],
    'two zeros of two types in one statement': [
      fragment(
        `const r = h(${BIG_ZERO}()) + g(array<array<f32, 400>, 400>()); return vec4(r, 0., 0., 1.);`,
        helper + 'function g(a: array<array<f32, 400>, 400>): f32 { return a[1][2]; }',
      ),
      8673,
      8743,
    ],
    'a select of two zeros': [
      fragment(
        `const c = n > 1; const a = c ? ${BIG_ZERO}() : ${BIG_ZERO}(); return vec4(a[1][2], 0., 0., 1.);`,
        U,
      ),
      3969,
      457721,
    ],
    'a zero in each branch of an if': [
      fragment(
        `let s = 0.; if (n > 1) { const a = ${BIG_ZERO}(); s = a[1][2]; } else { const b = ${BIG_ZERO}(); s = b[2][2]; } return vec4(s, 0., 0., 1.);`,
        U,
      ),
      3944,
      4091,
    ],
    'a zero inside and outside a loop': [
      fragment(
        `const o = ${BIG_ZERO}(); let s = 0.; for (let i = 0; i < n; i++) { const a = ${BIG_ZERO}(); s += a[i][i] + o[i][i]; } return vec4(s, 0., 0., 1.);`,
        U,
      ),
      3959,
      4101,
    ],
    'a wide zero in a loop': [
      loop('const a = array<vec4<f32>, 20000>(); s += a[i].x;'),
      140325,
      140478,
    ],
    'a helper called by a helper called from a loop': [
      loop(
        's += g1(i);',
        U +
          `function g2(i: i32): f32 { const a = ${BIG_ZERO}(); return a[i][i]; }\nfunction g1(i: i32): f32 { return g2(i) + 1.; }`,
      ),
      4005,
      4151,
    ],
  };

  it.each(Object.entries(shapes))('%s', (_name, [source, wgslBefore, glslBefore]) => {
    const { result } = bothTake(source);
    expect(result.wgsl!.length).toBeLessThanOrEqual(wgslBefore);
    expect(result.glsl!.vertex.length + result.glsl!.fragment.length).toBeLessThanOrEqual(
      glslBefore,
    );
  });
});

describe('a marker is settled at every place the front end can put it', () => {
  const header = (decls: string, body: string): string =>
    `"use typeshade";\nfunction h(a: ${BIG}): number { return a[1][2] + 3; }\n${decls}\nexport function f(): number { ${body} }\n`;
  const cases: Record<string, [string, number]> = {
    'a for init': [
      header('', `let s = 0; for (let k = h(${BIG}()); k < 5; k++) { s += k; } return s;`),
      7,
    ],
    'a for condition': [
      header('', `let s = 0; for (let k = 0; k < i32(h(${BIG}())); k++) { s += k; } return s;`),
      3,
    ],
    'a for update': [
      header('', `let s = 0; for (let k = 0; k < 9; k += h(${BIG}())) { s += 1; } return s;`),
      3,
    ],
    'a while condition': [
      header('', `let i = 0; while (i < i32(h(${BIG}())) - 1) { i++; } return i;`),
      2,
    ],
    'a switch scrutinee': [
      header('', `switch (i32(h(${BIG}()))) { case 3: return 7; default: return 1; }`),
      7,
    ],
    'a switch case body': [
      header(
        '',
        `switch (i32(2)) { case 2: { const a = ${BIG}(); return a[1][1] + 5; } default: return 1; }`,
      ),
      5,
    ],
    'an if and an else if condition': [
      header(
        '',
        `if (h(${BIG}()) > 100) { return 1; } else if (h(${BIG}()) > 2) { return 2; } return 3;`,
      ),
      2,
    ],
    'an index of the zero itself': [header('', `return ${BIG}()[3][4] + 8;`), 8],
    'a return of the zero': [
      `"use typeshade";\nfunction g(): ${BIG} { return ${BIG}(); }\nexport function f(): number { const a = g(); return a[2][2] + 9; }\n`,
      9,
    ],
    'a select': [
      header('', `const c = 1; const a = c > 0 ? ${BIG}() : ${BIG}(); return a[1][2] + 4;`),
      4,
    ],
    'a class field': [
      `"use typeshade";\nclass C { a: ${BIG}; b: number = 4; constructor() {} }\nexport function f(): number { const c = new C(); return c.a[2][2] + c.b; }\n`,
      4,
    ],
    'a struct field': [
      `"use typeshade";\ninterface S { a: ${BIG}; b: array<vec4<f32>, 20000>; }\nexport function f(): number { const s: S = { a: ${BIG}(), b: array<vec4<f32>, 20000>() }; return s.a[1][1] + s.b[3].x + 6; }\n`,
      6,
    ],
    'an assignment to a local': [
      header('', `let a = ${BIG}(); a[1][1] = 5; a = ${BIG}(); return a[1][1] + 2;`),
      2,
    ],
    'a fill of zeros': [
      header('', 'const a = new Array(300).fill(new Array(300).fill(0.)); return a[1][1] + 3;'),
      3,
    ],
    'a map over the zero': [
      header('', `const a = ${BIG}(); const b = a.map((r) => r[0]); return b[2] + 1;`),
      1,
    ],
    'two zeros': [
      header('', `const a = ${BIG}(); const b = ${BIG}(); return a[1][1] + b[2][2] + 1;`),
      1,
    ],
    'a loop body': [
      header(
        '',
        `let s = 0; for (let i = 0; i < 3; i++) { const a = ${BIG}(); s += a[i][i] + 1; } return s;`,
      ),
      3,
    ],
  };

  it.each(Object.entries(cases))('%s', (_place, [source, want]) => {
    const { result } = bothTake(source);
    expect(result.eval('f', [])).toBe(want);
    expect(result.wgsl!.length).toBeLessThan(70000);
  });
});
