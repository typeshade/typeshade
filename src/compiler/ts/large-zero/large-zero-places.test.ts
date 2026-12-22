import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';

const BIG = 'array<array<f32, 300>, 300>';

describe('a marker in an entry function is settled at the places of a header, a condition and a scrutinee', () => {
  const entry = (body: string): string =>
    `"use typeshade";\ndeclare const n: uniform<i32>;\nfunction h(a: ${BIG}): f32 { return a[1][2] + 3.; }\n@fragment export function fs(): vec4<f32> { let s = 0.; ${body} return vec4(s, 0., 0., 1.); }\n`;
  const places: Record<string, string> = {
    'a for init': `for (let k = h(${BIG}()); k < 5.; k += 1.) { s += k; }`,
    'a for condition': `for (let k = 0; k < i32(h(${BIG}())); k++) { s += 1.; }`,
    'a for update': `for (let k = 0.; k < 9.; k += h(${BIG}())) { s += 1.; }`,
    'a while condition': `let i = 0; while (i < i32(h(${BIG}())) - 1) { i++; } s = f32(i);`,
    'a switch scrutinee': `switch (i32(h(${BIG}()))) { case 3: s = 7.; break; default: s = 1.; }`,
    'an else-if condition': `if (h(${BIG}()) > 100.) { s = 1.; } else if (h(${BIG}()) > 2.) { s = 2.; }`,
    'a return of a call': `s = h(${BIG}()) + h(${BIG}());`,
  };

  it.each(Object.entries(places))('%s', (_place, body) => {
    const { result } = bothTake(entry(body));
    expect(result.wgsl!.length).toBeLessThan(6000);
    expect(result.glsl!.fragment.length).toBeLessThan(6000);
  });
});
