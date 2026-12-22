// Verifies: Rule 12.7

import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';

const program = (body: string): string =>
  [
    '"use typeshade";',
    '/** Local doc. @param a the local input */',
    'function local(a: f32): f32 { return a + 1.; }',
    'class C { x: f32 = 0.; }',
    'export function f(x: f32): f32 {',
    body,
    '}',
    '',
  ].join('\n');

const LOCAL_DOCUMENTATION = '\n\nLocal doc.\n\n*@param* `a` — the local input';

describe('getHover: a property of an object literal is named without the variable that holds it', () => {
  const cases: readonly {
    readonly name: string;
    readonly body: string;
    readonly needle: string;
    readonly hover: string;
  }[] = [
    {
      name: 'a function value called through the property',
      body: '  const o = { k: local };\n  return o.k(x);',
      needle: 'k(x)',
      hover: '```ts\n(property) k: (a: f32) => f32\n```' + LOCAL_DOCUMENTATION,
    },
    {
      name: 'the property where the object literal declares it',
      body: '  const o = { k: local };\n  return o.k(x);',
      needle: 'k: local',
      hover: '```ts\n(property) k: (a: f32) => f32\n```',
    },
    {
      name: 'a value property',
      body: '  const o = { k: 1. };\n  return o.k + x;',
      needle: 'k + x',
      hover: '```ts\n(property) k: number\n```',
    },
    {
      name: 'a property of a nested object literal',
      body: '  const o = { i: { k: local } };\n  return o.i.k(x);',
      needle: 'k(x)',
      hover: '```ts\n(property) k: (a: f32) => f32\n```' + LOCAL_DOCUMENTATION,
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      expect(bothHalves(program(c.body)).hover(c.needle)).toBe(c.hover);
    });
  }

  it('keeps the owner of a class field and of a builtin member', () => {
    const halves = bothHalves(program('  const c = new C();\n  return c.x + vec2f(x).y;'));
    expect(halves.hover('x + vec2f')).toBe('```ts\n(property) C.x: f32\n```');
    expect(halves.hover('y;')).toBe('```ts\n(property) vec2.y: f32\n```');
  });
});
