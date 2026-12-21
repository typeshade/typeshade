// Verifies: Rule 8.17
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../../../testing/both-halves.js';

function typescriptValue(source: string, fn: string, args: readonly number[]): number {
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports: Record<string, (...a: number[]) => number> = {};
  new Function('exports', 'f32', 'i32', 'u32', js)(
    exports,
    Math.fround,
    (v: number) => v | 0,
    (v: number) => v >>> 0,
  );
  return exports[fn]!(...args);
}

function agrees(source: string, args: readonly number[] = [5]): void {
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  const want = typescriptValue(source, 'h', args);
  expect(halves.result.eval('h', [...args])).toBe(want);
}

const program = (top: string, body: string): string =>
  `"use typeshade"\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

const OUTER_TYPED = 'function k(y: f32): f32 { return y + 1.; }';

describe('a function value held before a block keeps the function it named (issue #2465, Rule 8.17)', () => {
  const inner: readonly (readonly [string, string])[] = [
    ['a typed function declaration', 'function k(y: f32): f32 { return y * 7.; }'],
    ['an untyped function declaration', 'function k(y) { return y * 7.; }'],
    ['a typed const arrow', 'const k = (y: f32): f32 => y * 7.;'],
  ];
  for (const [innerForm, declaration] of inner) {
    it(`calls the module function held before the block of ${innerForm}`, () => {
      agrees(program(OUTER_TYPED, `const cb = k;\n{ ${declaration} return cb(x) + k(x); }`));
    });
  }

  it('calls a local function of the body held before the block that shadows it', () => {
    agrees(
      program(
        '',
        'const k = (y: f32): f32 => y + 1.;\nconst cb = k;\n' +
          '{ function k(y: f32): f32 { return y * 7.; } return cb(x) + k(x); }',
      ),
    );
  });

  it('calls the value held in an outer block from a nested block that shadows the name', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\n{ const cb = k;\n  { function k(y: f32): f32 { return y * 7.; } acc = cb(x) + k(x); }\n' +
          '  acc = acc + cb(x);\n}\nreturn acc;',
      ),
    );
  });

  it('switches between the held outer function and the inner one of the same name', () => {
    agrees(
      program(
        OUTER_TYPED,
        'const a = k;\n{ function k(y: f32): f32 { return y * 7.; }\n' +
          '  const b = x > 2. ? k : a;\n  return a(x) * 10. + b(x); }',
      ),
    );
  });

  it('hands the held value to a parameter of function type inside the block', () => {
    agrees(
      program(
        `${OUTER_TYPED}\nfunction apply(f: (y: f32) => f32, y: f32): f32 { return f(y); }`,
        'const cb = k;\n{ function k(y: f32): f32 { return y * 7.; } return apply(cb, x) + apply(k, x); }',
      ),
    );
  });

  it('emits the issue fragment with the outer function', () => {
    const halves = bothTake(
      '"use typeshade";\nfunction k(a: u32, b: u32) { return a; }\n' +
        'export function t(c: bool): f32 { const cb = k; { function k(a: u32, b: u32) { return u32(7); } ' +
        'return f32(cb(u32(1), u32(2))); } }\n' +
        '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> ' +
        '{ return vec4(t(uv.x > 0.5), 0., 0., 1.); }\n',
    );
    expect(halves.result.wgsl).toContain('return vec4<f32>(1.0, 0.0, 0.0, 1.0);');
    expect(halves.result.eval('t', [true])).toBe(1);
  });
});
