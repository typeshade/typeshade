// Verifies: Rule 8.8, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const CALLED =
  '"ys" would name an object that "get()" gives back, which may already have a name, and the ' +
  'function writes an object after that. One object under two names is not supported yet ' +
  '(change 0142, stage 2). Read what you need from the call first, or write through the name ' +
  'that holds the object.';

function typescriptValue(body: string): unknown {
  const js = ts.transpileModule(body, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports: Record<string, () => unknown> = {};
  new Function('exports', 'u32', 'f32', js)(exports, Number, Number);
  return exports.f!();
}

function sameValue(body: string, expected: number): void {
  const halves = bothTake(`"use typeshade";\n${body}\n`);
  expect(typescriptValue(body)).toBe(expected);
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
