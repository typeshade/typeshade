// Verifies: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type F = (a: f32) => f32;
function g(a: f32): f32 { return a + 1.; }
function h(a: f32): f32 { return a * 3.; }
function pick(x: f32): F | undefined { return x > 1. ? g : undefined; }
function orNull(x: f32): F | null { return x > 1. ? g : null; }
`;

const program = (body: string, declarations = ''): string =>
  `${HEAD}${declarations}\nexport function f(x: f32): f32 { ${body} }\n`;

function runs(source: string): void {
  for (const x of [0, 2]) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
}

describe('a call of an optional function by its name', () => {
  it.each([
    ['if', 'if (v !== undefined) { return v(x); } return 9.;'],
    ['else', 'if (v === undefined) { return 9.; } else { return v(x); }'],
    ['an early return', 'if (v === undefined) { return 9.; } return v(x);'],
    ['a loose test', 'if (v != null) { return v(x); } return 9.;'],
    ['a conditional', 'return v !== undefined ? v(x) : 9.;'],
    ['&&', 'if (v !== undefined && v(x) > 2.) { return 1.; } return 9.;'],
    ['||', 'if (v === undefined || v(x) > 2.) { return 1.; } return 9.;'],
    [
      'continue',
      'let s = 0.; for (let i = 0; i < 3; i++) { if (v === undefined) { continue; } s += v(x); } return s;',
    ],
    ['a while loop', 'let s = 0.; while (v !== undefined && s < 5.) { s += v(x); } return s;'],
    ['a call in its own argument', 'if (v !== undefined) { return v(v(x)); } return 9.;'],
    ['a closure', 'const q = (): f32 => (v !== undefined ? v(x) : 9.); return q();'],
  ])('runs after %s', (_, body) => {
    runs(program(`const v = pick(x); ${body}`));
  });

  it.each([
    ['null', 'const v = orNull(x); if (v !== null) { return v(x); } return 9.;'],
    ['a let that a write fills', 'let v: F | undefined; v = h; return v(x);'],
    [
      'a function that captures',
      'const k = x * 2.; const v: F | undefined = x > 1. ? (a) => a + k : undefined; if (v !== undefined) { return v(x); } return 9.;',
    ],
    [
      'a function that writes a captured variable',
      'let n = 0.; const v: F | undefined = x > 1. ? (a) => { n += 1.; return a; } : undefined; if (v !== undefined) { v(x); } return n;',
    ],
    [
      'an argument with an effect',
      'let n = 1.; const up = (): f32 => { n += 1.; return n; }; const v = pick(x); if (v !== undefined) { return v(up()) + n * 10.; } return n;',
    ],
  ])('runs with %s', (_, body) => {
    runs(program(body));
  });

  it('runs on a parameter', () => {
    const ap =
      'function ap(x: f32, v: F | undefined): f32 { if (v !== undefined) { return v(x); } return 9.; }';
    runs(program('return ap(x, pick(x));', ap));
  });
});

describe('a call of "v ?? f"', () => {
  it.each([
    ['a function of the file', 'return (v ?? h)(x);'],
    ['an arrow function', 'return (v ?? ((a: f32) => a + 5.))(x);'],
    ['an effect in the argument', 'return (v ?? h)(up()) + n * 10.;'],
    ['an effect in the callee, once', 'return (pick(up()) ?? h)(n) + n * 10.;'],
    ['a dropped result', '(v ?? h)(up()); return n;'],
  ])('runs with %s', (_, body) => {
    const up = 'let n = 0.; const up = (): f32 => { n += 1.; return n; };';
    runs(program(`${up} const v = pick(x); ${body}`));
  });
});

describe('a call of an optional function that nothing tested', () => {
  const absent = (what: string, type: string, remedy: string): string =>
    `"${what}" is "(p1: f32) => f32 | ${type}" here, and a call needs a function. ${remedy}, and call it there.`;
  const tested = (what: string): string => `Test it first, "if (${what} !== undefined)"`;
  const taken = (what: string): string =>
    `Take it in a const first, "const f = ${what}; if (f !== undefined)"`;

  it.each([
    ['const v = pick(x); return v(x);', absent('v', 'undefined', tested('v'))],
    ['const v = pick(x); v(x); return 1.;', absent('v', 'undefined', tested('v'))],
    ['const v = orNull(x); return v(x);', absent('v', 'null', 'Test it first, "if (v !== null)"')],
    [
      'const o: { cb: F | undefined } = { cb: pick(x) }; return o.cb(x);',
      absent('o.cb', 'undefined', tested('o.cb')),
    ],
    ['return (pick(x))(x);', absent('pick(x)', 'undefined', taken('pick(x)'))],
    ['const v = pick(x); return (v)(x);', absent('v', 'undefined', tested('v'))],
    ['return pick(x)(x);', absent('pick(x)', 'undefined', taken('pick(x)'))],
    [
      'const v = pick(x); const w = pick(x + 1.); return (v ?? w)(x);',
      absent('v ?? w', 'undefined', taken('v ?? w')),
    ],
    [
      'const a: array<F | undefined, 2> = [g, undefined]; return a[0](x);',
      absent('a[0]', 'undefined', taken('a[0]')),
    ],
    [
      'const v: F | null | undefined = x > 1. ? g : null; return v(x);',
      absent('v', 'null | undefined', 'Test it first, "if (v != null)"'),
    ],
  ])('is refused in both halves: %s', (body, sentence) => {
    bothRefuse(program(body), 'TS8003', sentence);
  });

  it('names a function as the value of the absent case', () => {
    bothRefuse(
      program('const v = pick(x); return v!(x);'),
      'TS8003',
      '"v!" asserts that "v" is there, which a shader cannot check. Test it, "if (v !== undefined)", or give the absent case a value, "v ?? f".',
    );
  });

  it('keeps the sentence of a value that is no function', () => {
    const { result } = bothRefuse(
      program('const v: f32 | undefined = x; return v(x);'),
      'TS8004',
      '"v" is not a function that can be called here.',
    );
    expect(result.wgsl ?? '').toBe('');
  });
});
