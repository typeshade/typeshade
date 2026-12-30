// Verifies: Rule 8.8, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { withSharedApi } from './program/session.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  new Function('exports', 'f32', 'u32', js)(exports, Math.fround, (v: number) => v >>> 0);
  return exports['f']!();
}

const program = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function f(): f32 {\n  ${body}\n}\n`;

const MODULE = 'let g = [u32(1), u32(2)];';

describe('xs.slice() of numbers is a copy (issue #2459, Rule 8.8)', () => {
  const agreeing: readonly (readonly [string, string, string])[] = [
    [
      'a write to the copy of a module array',
      MODULE,
      'const ys = g.slice(); ys[0] = u32(7); return f32(g[0]);',
    ],
    [
      'a write to a module array after its copy',
      MODULE,
      'const ys = g.slice(); g[0] = u32(7); return f32(ys[0]);',
    ],
    [
      'a write to the copy, then a read of both',
      MODULE,
      'let ys = g.slice(); ys[1] = u32(4); return f32(g[1]) + f32(ys[1]) * 10.0;',
    ],
    [
      'a parenthesized slice',
      MODULE,
      'const ys = (g.slice()); ys[0] = u32(7); return f32(g[0]) + f32(ys[0]) * 10.0;',
    ],
    [
      'indexOf on the copy after a write to the source',
      MODULE,
      'const ys = g.slice(); g[0] = u32(7); return f32(ys.indexOf(u32(1)));',
    ],
    [
      'includes on the copy after a write to the source',
      MODULE,
      'const ys = g.slice(); g[0] = u32(7); return ys.includes(u32(1)) ? 1.0 : 0.0;',
    ],
    [
      'forEach on the copy after a write to the source',
      MODULE,
      'const ys = g.slice(); g[0] = u32(7); let s = 0.0; ys.forEach((v) => { s += f32(v); }); return s;',
    ],
    [
      'map on the copy after a write to the source',
      MODULE,
      'const ys = g.slice(); g[0] = u32(7); return f32(ys.map((v) => v + u32(1))[0]);',
    ],
    [
      'fill on the copy',
      MODULE,
      'const ys = g.slice(); ys.fill(u32(9)); return f32(g[0]) + f32(ys[1]) * 10.0;',
    ],
    [
      'a second name of the copy',
      MODULE,
      'const ys = g.slice(); const zs = ys; zs[0] = u32(7); return f32(g[0]) + f32(ys[0]) * 10.0;',
    ],
    [
      'a copy of a second name',
      MODULE,
      'const ys = g; const zs = ys.slice(); zs[0] = u32(7); return f32(g[0]) + f32(zs[0]) * 10.0;',
    ],
    [
      'a write to the copy of a local const',
      '',
      'const a = [u32(1), u32(2)]; const ys = a.slice(); ys[0] = u32(7); return f32(a[0]) + f32(ys[0]) * 10.0;',
    ],
    [
      'a write to a local let after its copy',
      '',
      'let a = [u32(1), u32(2)]; let ys = a.slice(); a[1] = u32(5); return f32(ys[1]) + f32(a[1]) * 10.0;',
    ],
    [
      'a copy of a copy',
      '',
      'const a: array<f32, 2> = [1.0, 2.0]; const ys = a.slice(); const zs = ys.slice(); zs[0] = 5.0; ys[1] = 6.0; return a[0] + a[1] * 10.0 + ys[0] * 100.0 + zs[1] * 1000.0;',
    ],
  ];
  for (const [what, top, body] of agreeing) {
    it(`gives what TypeScript gives: ${what}`, () => {
      const source = program(top, body);
      expect(bothTake(source).result.eval('f')).toBe(typescriptValue(source));
    });
  }

  it('emits the module copy as its own var in WGSL and GLSL', () => {
    const { result } = bothTake(program(MODULE, agreeing[0]![2]));
    expect(result.wgsl).toContain('var ys: array<u32, 2> = g;');
    expect(result.wgsl).toContain('ys[0] = 7u;');
    expect(result.wgsl).not.toContain('g[0] = 7u;');
    const glsl = result.glsl?.fragment ?? '';
    expect(glsl).toMatch(/uint\[2\] ys = g;/);
    expect(glsl).toMatch(/ys\[0\] = 7u;/);
    expect(glsl).not.toMatch(/g\[0\] = 7u;/);
  });

  it('emits the local copy as its own var in WGSL and GLSL', () => {
    const { result } = bothTake(program('', agreeing[11]![2]));
    expect(result.wgsl).toContain('var ys: array<u32, 2> = a;');
    expect(result.wgsl).toContain('ys[0] = 7u;');
    expect(result.glsl?.fragment ?? '').toMatch(/uint\[2\] ys = a;/);
  });

  it('copies an array of vectors, which are values', () => {
    const local = bothTake(
      program(
        '',
        'const a = [vec2f(1.0, 2.0), vec2f(3.0, 4.0)]; const ys = a.slice(); ys[0] = vec2f(7.0, 8.0); ys[1].y = 9.0; return a[0].x + a[1].y * 10.0 + ys[0].x * 100.0 + ys[1].y * 1000.0;',
      ),
    );
    expect(local.result.eval('f')).toBe(1 + 40 + 700 + 9000);
    expect(local.result.wgsl).toContain('var ys: array<vec2<f32>, 2> = a;');
    const module = bothTake(
      program(
        'let g = [vec2f(1.0, 2.0), vec2f(3.0, 4.0)];',
        'const ys = g.slice(); g[0].x = 5.0; return ys[0].x + g[0].x * 10.0;',
      ),
    );
    expect(module.result.eval('f')).toBe(1 + 50);
  });
});

describe('xs.slice() and xs.map() go by the receiver, not by a member name (issue #2482, Rule 8.8)', () => {
  const OTHERS: readonly (readonly [string, string])[] = [
    ['an interface with a member slice', 'interface I { slice(): f32 }'],
    ['a class with a method slice', 'class C { slice(): f32 { return 0.0; } }'],
    ['a class with a field slice', 'class C { slice: f32 = 0.0; }'],
  ];
  const BODIES: readonly (readonly [string, string])[] = [
    [
      'a write to the module array after its copy',
      'const ys = g.slice(); g[1] = u32(9); return f32(ys[1]);',
    ],
    [
      'a write to the copy of a module array',
      'const ys = g.slice(); ys[0] = u32(7); return f32(g[0]) + f32(ys[0]) * 10.0;',
    ],
    [
      'a copy of a local array',
      'const a = [u32(1), u32(2)]; const ys = a.slice(); a[1] = u32(5); return f32(ys[1]) + f32(a[1]) * 10.0;',
    ],
    [
      'a copy of a copy',
      'const ys = g.slice(); const zs = ys.slice(); ys[0] = u32(6); return f32(zs[0]) + f32(ys[0]) * 10.0;',
    ],
    [
      'a copy of an annotated array',
      'const a: array<f32, 2> = [1.0, 2.0]; const ys = a.slice(); a[0] = 5.0; return ys[0] + a[0] * 10.0;',
    ],
  ];
  for (const [other, declaration] of OTHERS) {
    for (const [what, body] of BODIES) {
      it(`gives what TypeScript gives with ${other}: ${what}`, () => {
        const source = program(`${declaration}\n${MODULE}`, body);
        expect(bothTake(source).result.eval('f')).toBe(typescriptValue(source));
      });
    }
  }

  it('emits the module copy as its own var in WGSL and GLSL beside an interface with slice', () => {
    const { result } = bothTake(program(`interface I { slice(): f32 }\n${MODULE}`, BODIES[0]![1]));
    expect(result.wgsl).toContain('var ys: array<u32, 2> = g;');
    expect(result.wgsl).toContain('g[1] = 9u;');
    expect(result.glsl?.fragment ?? '').toMatch(/uint\[2\] ys = g;/);
  });

  const CLASS_RETURNS_FIELD = (method: string, args: string): string =>
    program(
      `class C { xs: array<u32, 2> = [u32(1), u32(2)]; ${method}(${args}): array<u32, 2> { return this.xs; } }`,
      `const c = new C(); const ys = c.${method}(${args === '' ? '' : 'u32(1)'}); c.xs[1] = u32(9); return f32(ys[1]);`,
    );
  const SECOND_NAME =
    'would name an object that "c.%" gives back, which may already have a name, and the function ' +
    'writes an object after that. One object under two names is not supported yet (change 0142, ' +
    'stage 2). Read what you need from the call first, or write through the name that holds the ' +
    'object.';

  it('keeps refusing a second name of what a class method slice gives back', () => {
    const source = CLASS_RETURNS_FIELD('slice', '');
    expect(typescriptValue(source)).toBe(9);
    bothRefuse(source, 'TS8099', `"ys" ${SECOND_NAME.replace('%', 'slice()')}`);
  });

  it('refuses a second name of what a class method map gives back', () => {
    const source = CLASS_RETURNS_FIELD('map', 'k: u32');
    expect(typescriptValue(source)).toBe(9);
    bothRefuse(source, 'TS8099', `"ys" ${SECOND_NAME.replace('%', 'map(u32(1))')}`);
  });

  it('still copies xs.map() of numbers beside a class with a method map', () => {
    const source = program(
      `class C { map(): f32 { return 0.0; } }\n${MODULE}`,
      'const ys = g.map((v) => v + u32(1)); g[0] = u32(7); return f32(ys[0]) + f32(g[0]) * 10.0;',
    );
    expect(bothTake(source).result.eval('f')).toBe(typescriptValue(source));
  });
});

const CALLED =
  '"ys" would name an object that "get()" gives back, which may already have a name, and the ' +
  'function writes an object after that. One object under two names is not supported yet ' +
  '(change 0142, stage 2). Read what you need from the call first, or write through the name ' +
  'that holds the object.';

function sameValue(body: string, expected: number): void {
  const source = `"use typeshade";\n${body}\n`;
  const halves = bothTake(source);
  expect(typescriptValue(source)).toBe(expected);
  expect(halves.result.eval?.('f', [])).toBe(expected);
  expect(halves.result.wgsl).toBeTruthy();
  expect(halves.result.glsl).toBeTruthy();
}

describe('a function that returns a module variable gives an object that has a name', () => {
  for (const kind of ['let', 'const'])
    it(`a write through the result of get() of a module ${kind} is refused in both halves`, () => {
      bothRefuse(
        `"use typeshade";\n${kind} g = [u32(1), u32(2)];\nfunction get() { return g; }\n` +
          'export function f(): f32 { const ys = get(); ys[0] = u32(7); return f32(g[0]); }\n',
        'TS8099',
        CALLED,
      );
    });

  it('a write through the result of get() of a typed module array is refused', () => {
    bothRefuse(
      '"use typeshade";\nlet g: array<u32, 2> = [u32(1), u32(2)];\n' +
        'function get(): array<u32, 2> { return g; }\n' +
        'export function f(): f32 { const ys = get(); ys[0] = u32(7); return f32(g[0]); }\n',
      'TS8099',
      CALLED,
    );
  });

  it('a read of the result of get() takes the value TypeScript gives', () => {
    sameValue(
      'let g = [u32(1), u32(2)];\nfunction get() { return g; }\n' +
        'export function f(): f32 { const ys = get(); return f32(ys[0] + g[1]); }',
      3,
    );
  });

  it('a write through a second name of the module variable writes it', () => {
    sameValue(
      'let g = [u32(1), u32(2)];\n' +
        'export function f(): f32 { const ys = g; ys[0] = u32(7); return f32(g[0]); }',
      7,
    );
  });

  it('a function that returns a local it built still gives a new object', () => {
    sameValue(
      'let g = [u32(1), u32(2)];\n' +
        'function mk() { const a = [u32(4), u32(5)]; return a; }\n' +
        'export function f(): f32 { const ys = mk(); ys[0] = u32(7); return f32(ys[0] + g[0]); }',
      8,
    );
  });

  it('a local built in a block of the function still gives a new object', () => {
    sameValue(
      'let g = [u32(1), u32(2)];\n' +
        'function mk(k: bool) { if (k) { const a = [u32(4), u32(5)]; return a; } ' +
        'const b = [u32(6), u32(5)]; return b; }\n' +
        'export function f(): f32 { const ys = mk(true); ys[0] = u32(7); return f32(ys[0] + g[0]); }',
      8,
    );
  });

  it('a local function that returns a local of its outer function gives a named object', () => {
    bothRefuse(
      '"use typeshade";\nexport function f(): f32 { const a = [u32(1), u32(2)]; ' +
        'function inner() { return a; } const ys = inner(); ys[0] = u32(7); return f32(a[0]); }\n',
      'TS8099',
      CALLED.replace('"get()"', '"inner()"'),
    );
  });
});

describe('a call that gives an argument back and takes a default (Rule 8.8)', () => {
  const HELD = 'interface N { x: f32; }\nlet g: N = { x: 1. };\n';
  const WRITES = 'function wr(o: N): f32 { o.x = o.x + 50.; return o.x; }';
  const gives = (fallback: string): string =>
    `${HELD}function add(v: f32): f32 { g.x += v; return v; }\n` +
    `function same(o: N, v: f32 = ${fallback}): N { return o; }\n${WRITES}`;

  it.each([
    ['a default with no effect', gives('2.'), 'wr(same(g))', 51],
    ['a default that writes, with its argument given', gives('add(5.)'), 'wr(same(g, 1.))', 51],
  ])('passes on the object for %s', (_name, top, call, want) => {
    sameValue(`${top}\nexport function f(): f32 { g.x = 1.; return ${call}; }`, want);
  });

  it.each(['same(g)', 'same(g, undefined)'])('does not drop the default of %s', (call) => {
    bothRefuse(
      program(gives('add(5.)'), `return wr(${call});`),
      'TS8073',
      `"wr" writes its parameter "o", and "${call}" may be an object that already has a name. ` +
        'Passing it on from an expression is not supported yet (change 0142, stage 2). ' +
        'Write an if that calls "wr" with each object by its name.',
    );
  });
});
