// Verifies: Rule 8.8, Rule 12.7 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

function typescriptValue(source: string): number {
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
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
