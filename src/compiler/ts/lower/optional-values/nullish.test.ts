import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let n: f32 = 0.;
function g(z: f32): f32 { n += 1.; return z; }
function above(k: f32): f32 | undefined { return k > 2. ? k : undefined; }
export function t(x: f32): f32 {
  n = 0.;
  let q: f32 | undefined = undefined;
`;

const gives = (body: string, want: number) =>
  takesAsTypeScript(`${HEAD}${body}  return n * 10. + (q ?? 1.);\n}\n`, 't', [3], want);

describe('"??=" on a local that a function in the body captures (#3370)', () => {
  it('writes the local of the caller, once', () => {
    const { result } = gives('  const f = (): void => { q ??= g(3.); };\n  f(); f();\n', 13);
    expect(result.wgsl).toContain('fn t_f(q: ptr<function, _opt_f32_>)');
  });

  it.each([
    [
      'a nested function',
      'const f = (): void => { const h = (): void => { q ??= g(3.); }; h(); h(); };',
      13,
    ],
    [
      'a function that calls it',
      'const h = (): void => { q ??= g(3.); }; const f = (): void => { h(); };',
      13,
    ],
    ['a function declaration', 'function f(): void { q ??= g(3.); }', 13],
    ['a right side that may be absent', 'const f = (): void => { q ??= above(x); };', 3],
    ['a right side that is absent', 'const f = (): void => { q ??= above(1.); };', 1],
    ['a branch', 'const f = (): void => { if (n < 1.) { q ??= g(4.); } };', 14],
  ])('writes it through %s', (_, declared, want) => {
    gives(`  ${declared}\n  f(); f();\n`, want);
  });

  it('writes it in a callback of an array method', () => {
    gives('  const a = [4., 5.];\n  a.forEach((v) => { q ??= g(v); });\n', 14);
  });

  it('fills the local again after a write of undefined', () => {
    gives('  const f = (): void => { q ??= g(3.); };\n  f(); q = undefined; f(); f();\n', 23);
  });

  it('reads the local before the call that writes it', () => {
    gives(
      '  const f = (): f32 => { q ??= g(3.); return 1.; };\n  n = (q ?? 5.) + f() + (q ?? 5.);\n',
      93,
    );
  });

  it('takes an argument that reads the local', () => {
    gives('  const f = (a: f32): void => { q ??= a; };\n  f(q ?? 7.); f(8.);\n', 7);
  });

  const program = (body: string): string => `${HEAD}${body}  return q ?? 1.;\n}\n`;

  it('refuses the local as an argument of the function that writes it, as "=" does', () => {
    for (const operator of ['??=', '='])
      bothRefuse(
        program(`  const f = (a: f32 | undefined): void => { q ${operator} a; };\n  f(q);\n`),
        'TS8074',
        'This call hands "q" to "t_f" twice, and "t_f" writes one of the two: one object under two ' +
          'names inside "t_f", which is not supported yet (change 0142, stage 2). Pass two ' +
          'variables, or give "t_f" one parameter for it.',
      );
  });

  it('refuses a recursive function that writes the local, as "=" does', () => {
    for (const operator of ['??=', '='])
      bothRefuse(
        program(
          `  function r(d: i32): void { if (d <= 0) { return; } q ${operator} 3.; r(d - 1); }\n  r(3);\n`,
        ),
        'TS8031',
        '"r" is in a call cycle that writes "q", a variable of a function around it. This is not ' +
          'supported yet (change 0163).',
      );
  });
});
