import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const typed = (top: string, body: string): string => `"use typeshade";
${top}
function g(ws: array<u32, 3>): f32 {
	${body}
}

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	const acc = g(array<u32, 3>(u32(1), u32(2), u32(3)));
	return vec4(acc, 0., 0., 1.);
}
`;

const local = (body: string): string => `"use typeshade";

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
	${body}
	return vec4(acc, 0., 0., 1.);
}
`;

const STEM = (name: string): string =>
  `typeshade TS8003: "${name}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means.`;

const refusedUpToTheEdit = (source: string, name: string): void => {
  const h = bothHalves(source);
  const stems = (lines: readonly string[]) => lines.map((l) => l.split(' Write "')[0]);
  expect(stems(h.compiler)).toEqual([STEM(name)]);
  expect(stems(h.editor)).toEqual([STEM(name)]);
};

const WRAPS = (name: string, edit: string): string =>
  `"${name}" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means. Write "${edit}" for the ${edit.startsWith('i32') ? 'i32' : 'u32'} value.`;

describe('issues 2390 and 2379: an array method callback in the reading walker (Rule 5.1)', () => {
  it.each([
    ['an expression body', '(a, w) => 3000000000 | 0, u32(0)'],
    ['a block body', '(a, w) => { return 3000000000 | 0; }, u32(0)'],
    ['one argument', '(a, w) => 3000000000 | 0'],
  ])('refuses a reduce on a typed receiver with %s in both halves', (_name, args) => {
    refusedUpToTheEdit(typed('', `const s = ws.reduce(${args}); return f32(s);`), 's');
  });

  it('refuses a named callback function in both halves (#2379)', () => {
    refusedUpToTheEdit(
      typed(
        'function h(a: u32, w: u32) { return 3000000000 | 0; }',
        'const s = ws.reduce(h, u32(0)); return f32(s);',
      ),
      's',
    );
  });

  it('refuses a use of the accumulator inside the callback in both halves', () => {
    bothRefuse(
      typed(
        '',
        'let t = 0.; ws.reduce((a, w) => { t = f32(a); return 3000000000 | 0; }, u32(0)); return t;',
      ),
      'TS8003',
      WRAPS('a', 'i32(a)'),
    );
  });

  it('refuses the value parameter over a map of the constant in both halves', () => {
    bothRefuse(
      typed(
        '',
        'let t = 0.; ws.map((w) => 3000000000 | 0).forEach((x) => { t = f32(x); }); return t;',
      ),
      'TS8003',
      WRAPS('x', 'i32(x)'),
    );
  });

  it('refuses the value parameter over an array written with the constant in both halves', () => {
    bothRefuse(
      local(
        'const xs = [u32(1), u32(2)]; xs[1] = 3000000000 | 0; let acc = 0.; xs.forEach((x) => { acc = f32(x); });',
      ),
      'TS8003',
      '"3000000000 | 0" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "u32" written for the elements of "xs" does not say which value it means. Write "u32(3000000000 | 0)" for the u32 value.',
    );
  });

  it.each([
    [
      'held in a variable',
      'function h(a: u32, w: u32) { return 3000000000 | 0; }',
      'const cb = h; const s = ws.reduce(cb, u32(0)); return f32(s);',
    ],
    [
      'chosen by a condition',
      'function h(a: u32, w: u32) { return 3000000000 | 0; }\nfunction k(a: u32, w: u32) { return a; }',
      'const s = ws.reduce(ws[0] > u32(1) ? h : k, u32(0)); return f32(s);',
    ],
    [
      'returned by a call',
      'function h(a: u32, w: u32) { return 3000000000 | 0; }\nfunction mk() { return h; }',
      'const s = ws.reduce(mk(), u32(0)); return f32(s);',
    ],
  ])('refuses a callback %s in both halves', (_name, top, body) => {
    const h = bothHalves(typed(top, body));
    expect(h.compiler.length).toBeGreaterThan(0);
    expect(h.compiler.every((l) => l.startsWith('typeshade TS8003: '))).toBe(true);
    expect(h.editor.map((l) => l.split(' Write "')[0])).toEqual(
      h.compiler.map((l) => l.split(' Write "')[0]),
    );
  });

  it.each([
    [
      'a typed helper over the accumulator',
      'function h(x: u32) { return x | u32(1); }',
      'const s = ws.reduce((a, w) => a | h(w), u32(0)); return f32(s);',
    ],
    [
      'an operand that fits both readings',
      '',
      'const s = ws.reduce((a, w) => a | (1 | 0), u32(0)); return f32(s);',
    ],
  ])('takes %s in both halves', (_name, top, body) => {
    expect(bothTake(typed(top, body)).hover('s =')).toContain('u32');
  });

  it('takes a forEach over typed elements in both halves', () => {
    bothTake(
      local(
        'const xs = [u32(1), u32(2)]; let acc = 0.; xs.forEach((x) => { acc = acc + f32(x); });',
      ),
    );
  });
});
