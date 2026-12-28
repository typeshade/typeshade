// Verifies: Rule 3.2, Rule 8.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothTake, NO_LIBRARY_WARNING } from '../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;

const values = (source: string, x: number): readonly unknown[] => {
  const { module } = bothTake(source, {
    allowedWarnings: [NO_LIBRARY_WARNING],
  }).result;
  return [compileModule(module).fns.t!(x), compileModuleJs(module).fns.t!(x)];
};

const MADE = [
  '_rs_sp',
  '_rs_pc',
  '_rs_at',
  '_rs_entry',
  '_rs_run',
  '_rs_p_a_n',
  '_rs_ret_a',
  '_rs_v_s',
  '_rs_t',
  '_rs_box_array_f32_2',
];

const each = (write: (name: string, i: number) => string, join = '\n'): string =>
  MADE.map(write).join(join);

const sum = each((name) => name, ' + ');

const cycle = (top: string, inside: string, params = '', args = ''): string =>
  program(`${top}
function a(n: i32${params}): f32 {
  if (n < 1) { return 1.; }
  let s = 2.;
  let xs = [s, s + 1.];
  for (let i: i32 = 0; i < 2; i++) {
    ${inside}
  }
  return b(n - 1${args}) + a(n - 1${args}) + s + xs[1];
}
function b(n: i32${params}): f32 { if (n < 1) { return 2.; } return a(n - 1${args}) * 1.; }`);

const entry = (call: string): string => `export function t(x: f32): f32 { return ${call} + x; }\n`;

const kinds: readonly {
  readonly kind: string;
  readonly source: string;
  readonly t: number;
}[] = [
  {
    kind: 'local',
    source:
      cycle('', `${each((name, i) => `const ${name} = ${i + 1}.;`)}\n    s += ${sum};`) +
      entry('a(3)'),
    t: 468,
  },
  {
    kind: 'parameter',
    source:
      cycle(
        '',
        `s += ${sum};`,
        each((name) => `, ${name}: f32`, ''),
        each((name) => `, ${name}`, ''),
      ) + entry(`a(3${each((_, i) => `, ${i + 1}.`, '')})`),
    t: 468,
  },
  {
    kind: 'module constant',
    source:
      cycle(
        each((name, i) => `const ${name}: f32 = ${i + 1}.;`),
        `s += ${sum};`,
      ) + entry('a(3)'),
    t: 468,
  },
  {
    kind: 'module variable',
    source:
      cycle(
        each((name, i) => `let ${name}: f32 = ${i + 1}.;`),
        `s += ${sum};`,
      ) + entry('a(3)'),
    t: 468,
  },
  {
    kind: 'function',
    source:
      cycle(
        each((name, i) => `function ${name}(): f32 { return ${i + 1}.; }`),
        `s += ${each((name) => `${name}()`, ' + ')};`,
      ) + entry('a(3)'),
    t: 468,
  },
];

const two = (first: string, second: string, call = 'a(3)'): string =>
  program(`function a(n: i32): f32 {
  let m = 0.;
  ${first}
  return n < 1 ? m : b(n - 1) + m;
}
function b(n: i32): f32 {
  let m = 0.;
  ${second}
  return n < 1 ? m : a(n - 1) + m;
}
export function t(x: f32): f32 { return ${call} + x; }`);

const clashes: readonly {
  readonly name: string;
  readonly source: string;
  readonly t: number;
}[] = [
  {
    name: 'a loop counter in both functions',
    source: two(
      'for (let i: i32 = 0; i < 3; i++) { m += f32(i); }',
      'for (let i: i32 = 0; i < 4; i++) { m += f32(i) * 10.; }',
    ),
    t: 127,
  },
  {
    name: 'a block local in both functions',
    source: two('if (n > 0) { const t = 3.; m += t; }', 'if (n > 1) { const t = 40.; m += t; }'),
    t: 47,
  },
  {
    name: 'the same name with two types',
    source: two(
      'if (n > 0) { const t: i32 = 3; m += f32(t / 2); }',
      'if (n > 0) { const t: f32 = 3.; m += t / 2.; }',
    ),
    t: 4.5,
  },
  {
    name: 'a nested block that shadows in one of the two',
    source: two(
      'if (n > 0) { const t = 1.; if (n > 1) { const t = 5.; m += t; } m += t; }',
      'if (n > 0) { const t = 100.; m += t; }',
    ),
    t: 108,
  },
  {
    name: 'a local that hides a parameter of the other function',
    source: program(`function a(n: i32): f32 {
  let m = 0.;
  if (n > 0) { const k = 7.; m += k; }
  return n < 1 ? m : b(n - 1, 2.) + m;
}
function b(n: i32, k: f32): f32 {
  let m = 0.;
  if (n > 0) { m += k; }
  return n < 1 ? m : a(n - 1) + m;
}
export function t(x: f32): f32 { return a(3) + x; }`),
    t: 17,
  },
  {
    name: 'three functions in one cycle',
    source: program(`function a(n: i32): f32 {
  let m = 0.;
  for (let i: i32 = 0; i < 2; i++) { const t = 1.; m += t; }
  return n < 1 ? m : b(n - 1) + m;
}
function b(n: i32): f32 {
  let m = 0.;
  for (let i: i32 = 0; i < 3; i++) { const t = 10.; m += t; }
  return n < 1 ? m : c(n - 1) + m;
}
function c(n: i32): f32 {
  let m = 0.;
  for (let i: i32 = 0; i < 4; i++) { const t = 100.; m += t; }
  return n < 1 ? m : a(n - 1) + m;
}
export function t(x: f32): f32 { return a(4) + x; }`),
    t: 465,
  },
];

const secondName = two(
  'for (let i: i32 = 0; i < 2; i++) { m += f32(i) + i1; }',
  'for (let i: i32 = 0; i < 3; i++) { m += f32(i) + i1; }',
);

const reported = program(`function r(b: f32, n: i32): f32 {
  if (n < 1) { return b; }
  let s = 0.;
  for (let i: i32 = 0; i < 2; i++) { const _rs_v_s = b * 2.; s += _rs_v_s + b; }
  return r(b, n - 1) + s;
}
export function t(x: f32): f32 { return r(x, 3); }`);

describe('the names that the lowering of a call cycle makes (Rule 3.2)', () => {
  it('leaves an author local named like a stack variable its own value', () => {
    expect(values(reported, 1)).toEqual([19, 19]);
  });

  it.each(kinds)('avoids the author names of each $kind', ({ source, t }) => {
    expect(values(source, 1)).toEqual([t, t]);
  });

  it.each(clashes)('keeps $name apart', ({ source, t }) => {
    expect(values(source, 1)).toEqual([t, t]);
  });

  it('gives a renamed local no name that the author wrote', () => {
    const source = secondName.replace('function a', 'let i1: f32 = 100.;\nfunction a');
    expect(values(source, 1)).toEqual([1009, 1009]);
  });

  it('writes the stack and the author local under two names', () => {
    const { wgsl } = bothTake(
      `${reported}@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(t(uv.x)); }\n`,
    ).result;
    expect(wgsl).toMatch(/var<private> _rs_v_s1\b/);
    expect(wgsl).not.toMatch(/_rs_v_s\[/);
  });
});
