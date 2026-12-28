// Verifies: Rule 6.3, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const TOP =
  'class S { k: f32; v: vec2 }\n' +
  'class C { static s = 3.; m(a: f32): f32 { return a + 1.; } }\n' +
  'function mk(a: f32): S { return { k: a, v: vec2(a) }; }\n' +
  'const xs = [4., 5.];\n';

const file = (body: string, top = TOP): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { ${body} }\n`;

describe('a list or an object that is no one value is read by parts (issue #3337)', () => {
  it.each<[a: string, b: string, body: string, value: number]>([
    ['x', 's.v', 'return a + b.y;', 4],
    ['sin(x) * 0.', 'vec2(1.)', 'return a + b.y;', 1],
    ['length(s.v) * 0.', 's.v', 'return a + b.x;', 2],
    ['xs[0]', 'vec2(3.)', 'return a + b.x;', 7],
    ['c.m(1.)', 's.v', 'return a + b.x;', 4],
    ['C.s', 's.v', 'return a + b.x;', 5],
    ['x > 1. && x < 3.', 'x', 'return a ? b : 0.;', 2],
    ['u32(7) % 4', '3', 'return f32(a) + b;', 6],
    ['x > 1. ? 5. : 6.', 'x > 1.', 'return b ? a : 0.;', 5],
    ['s', 'x', 'return a.k + b;', 4],
    ['g(x)', 's.v', 'return a + b.y;', 8],
  ])('takes %s beside %s as the names written by hand', (a, b, body, value) => {
    const before = 'const s = mk(x); const c = new C(); const g = (z: f32): f32 => z * 3.;';
    const hand = bothTake(file(`${before} const a = ${a}, b = ${b}; ${body}`)).result;
    expect(hand.eval('f', [2])).toBe(value);
    for (const pattern of [`[a, b] = [${a}, ${b}]`, `{ p: a, q: b } = { p: ${a}, q: ${b} }`]) {
      const { result } = bothTake(file(`${before} const ${pattern}; ${body}`));
      expect(result.eval('f', [2])).toBe(value);
      expect(result.wgsl).toBe(hand.wgsl);
    }
  });

  it('keeps one array, with the type that its elements share', () => {
    const { result, hover } = bothTake(file('const [a, b] = [1, x]; return a / 2 + b;'));
    expect(result.wgsl).toContain('array<f32, 2>');
    expect(hover('a, b')).toContain('const a: f32');
    expect(result.eval('f', [2])).toBe(2.5);
  });

  it('gives each name the type of its value where the declared struct cannot be built', () => {
    const { result, hover } = bothTake(
      file('const { k: p, v: q } = { k: f64(x), v: vec2(1.) }; return f32(p) + q.x;'),
    );
    expect(hover('p, v')).toContain('const p: f64');
    expect(result.eval('f', [2])).toBe(3);
  });

  it('reads each pattern of a file by itself, and one that reads another', () => {
    const body =
      'const [a, b] = [x, vec2(1.)]; const [c, d] = [b, a]; const [e] = [a]; ' +
      'return c.x + d + e;';
    expect(bothTake(file(body)).result.eval('f', [2])).toBe(5);
  });

  it('says the mistake of an element, and not the unlike types', () => {
    bothRefuse(
      file('const [a, b] = [nope, vec2(1.)]; return x;'),
      'TS8022',
      'Unknown identifier "nope".',
    );
  });
});
