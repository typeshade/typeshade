// Verifies: Rule 5.3, Rule 7.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../../testing/both-halves.js';

const program = (body: string, header = 'let i = 0; i < 40; i++'): string =>
  `"use typeshade";
declare const a: storage<array<f32>>;
declare const M: uniform<mat3x3f>;
declare const V: uniform<vec3f>;
export function t(p: f32): f32 {
  let s = 0.; let q: i32 = 0;
  for (${header}) { ${body} }
  return s + f32(q);
}`;

const wgslOf = (body: string, header?: string): string =>
  bothTake(program(body, header)).result.wgsl!;

describe('a loop counter beside a float operand (change 0207)', () => {
  it.each([
    ['s += @ * 0.5;'],
    ['s += 0.5 * @;'],
    ['s += @ / 2.;'],
    ['s += p / (@ + 1);'],
    ['s += p - @;'],
    ['s += @ % 2.5;'],
    ['s += p ** @;'],
    ['s += @ ** 0.5;'],
    ['s += a[i] * @;'],
    ['s += p * @ * @;'],
    ['if (@ < p) { s += 1.; }'],
    ['if (p >= @ - 1) { s += 1.; }'],
    ['if (@ === 2.) { s += 1.; }'],
    ['s += (V * @).x;'],
    ['s += (@ - V).y;'],
    ['const m = M * @; s += (m * V).x;'],
    ['const m = @ * M; s += (m * V).x;'],
    ['for (let x = 0.5; x < @; x += 1.) { s += x; }'],
    ['for (let x = 0.5; x < 9.; x += @ + 1) { s += x; }'],
  ])('reads %s with f32(i)', (body) => {
    expect(wgslOf(body.replaceAll('@', 'i'))).toBe(wgslOf(body.replaceAll('@', 'f32(i)')));
  });

  it.each([
    ['d += @;'],
    ['d += d * @ - @ / d;'],
    ['d %= @ + 1;'],
    ['d += d % (@ + 1) + @ % d;'],
    ['d += d ** @ + @ ** d;'],
    ['if (d < @ || @ === d) { s += 1.; }'],
    ['e = e * @ + e / (@ + 1);'],
    ['e = e % (@ + 1) - @ % e;'],
    ['e *= @; e %= @ + 1;'],
    ['m = m * @ + @ * m;'],
    ['m *= @;'],
  ])('reads %s with f64(i) beside doubles', (body) => {
    const wgsl = (counter: string): string =>
      wgslOf(
        `let d = f64(p); let e = vec2f64(d); let m = mat2<f64>(e, e);
         ${body.replaceAll('@', counter)} s += f32(d) + f32((m * e).x);`,
        'let i = 0; i < i32(p); i++',
      );
    expect(wgsl('i')).toBe(wgsl('f64(i)'));
    expect(wgsl('i')).toContain('df64_fromI32(i,');
  });

  it.each([
    ['a u32 bound', 'let i = 0; i < a.length; i++'],
    ['two names', 'let i = 0, j = 3; i < 40; i++, j--'],
    ['two tests', 'let i = 0; i < 40 && s < 9.; i++'],
    ['a start that counts down', 'let i = a.length - 1; i > 0; i--'],
  ])('reads the counter of a header with %s', (_label, header) => {
    const body = (c: string) => `s += a[i] * ${c} + (${c} - 2) * 0.5;`;
    expect(wgslOf(body('i'), header)).toBe(wgslOf(body('f32(i)'), header));
  });

  it('reads both names of a header with two', () => {
    const header = 'let i = 0, j = 3; i < 40; i++, j--';
    expect(wgslOf('s += (i - j) * 0.5 + a[j];', header)).toBe(
      wgslOf('s += (f32(i) - f32(j)) * 0.5 + a[j];', header),
    );
  });

  it('keeps the integer of a float tree that folds to an integer, as before', () => {
    expect(wgslOf('q += i + (1.5 + 0.5);')).toContain('q += (i + 2);');
    expect(wgslOf('q += i * 3; if (i === 2) { q += 1; }')).toContain('(i * 3)');
  });

  it('gives the values that JavaScript gives', () => {
    const loops: readonly (readonly [string, string, (p: number) => number])[] = [
      [
        'let i = -3; i <= 3; i++',
        's += (i - 2) * 0.5 + p * i * i;',
        (p) => {
          let s = 0;
          for (let i = -3; i <= 3; i++) s += (i - 2) * 0.5 + p * i * i;
          return s;
        },
      ],
      [
        'let i = 0; i < u32(p); i++',
        's += (i - 2) * 0.5 - -i;',
        (p) => {
          let s = 0;
          for (let i = 0; i < p; i++) s += (i - 2) * 0.5 - -i;
          return s;
        },
      ],
      [
        'let i = 9; i > 0; i -= 2',
        'if (i < p + 0.5) { s += p / i; }',
        (p) => {
          let s = 0;
          for (let i = 9; i > 0; i -= 2) if (i < p + 0.5) s += p / i;
          return s;
        },
      ],
      [
        'let i = 0; i < 5; i++',
        'for (let j = i; j < 5; j++) { s += (i - j) * 0.5 + sqrt(i * j + 1); }',
        () => {
          let s = 0;
          for (let i = 0; i < 5; i++)
            for (let j = i; j < 5; j++) s += (i - j) * 0.5 + Math.sqrt(i * j + 1);
          return s;
        },
      ],
    ];
    for (const [header, body, plain] of loops) {
      const { result } = bothTake(program(body, header));
      expect(result.eval('t', [5])).toBeCloseTo(plain(5), 9);
    }
  });
});
