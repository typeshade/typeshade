// Verifies: Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

function typescriptValue(source: string, fn: string, args: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (...a: number[]) => number> = {};
  new Function('exports', 'f32', 'i32', js)(exports, Math.fround, (v: number) => v | 0);
  return exports[fn]!(...args);
}

function agrees(source: string, args: readonly number[] = [5]): void {
  const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
  const want = typescriptValue(source, 'h', args);
  expect(halves.result.eval('h', [...args])).toBe(want);
}

const program = (top: string, body: string): string =>
  `"use typeshade"\n${top}\nexport function h(x: f32): f32 {\n${body}\n}\n`;

const OUTER_TYPED = 'function g(x: f32): f32 { return 1.0; }';
const OUTER_UNTYPED = 'function g(x): f32 { return 1.0; }';

describe('a local function declared in a block keeps its block (issue #2396, Rule 8.17)', () => {
  const inner: readonly (readonly [string, string])[] = [
    ['a typed const arrow', 'const g = (y: f32): f32 => y * 2.;'],
    ['an untyped const arrow', 'const g = (y) => y * 2.;'],
    ['a typed function declaration', 'function g(y: f32): f32 { return y * 2.; }'],
    ['an untyped function declaration', 'function g(y) { return y * 2.; }'],
  ];
  const outer: readonly (readonly [string, string])[] = [
    ['a typed module function', OUTER_TYPED],
    ['an untyped module function', OUTER_UNTYPED],
  ];
  for (const [innerForm, declaration] of inner) {
    for (const [outerForm, top] of outer) {
      it(`calls ${outerForm} after the block of ${innerForm}`, () => {
        agrees(
          program(
            top,
            `let acc = 0.;\n{ ${declaration} acc = g(x); }\nacc = acc + g(x);\nreturn acc;`,
          ),
        );
      });
    }
  }

  it('emits the call after the block of the issue to the module function', () => {
    const halves = bothTake(
      `"use typeshade"\n${OUTER_UNTYPED}\n@fragment\nexport function fs(): location<0, vec4> {\n` +
        `  let acc = 0.;\n  { const g = (y) => f32(y); acc = g(2); }\n` +
        `  acc = acc + g(3000000000 | 0);\n  return vec4(acc, 0., 0., 1.);\n}\n`,
    );
    expect(halves.result.wgsl).not.toContain('f32(3000000000u)');
    expect(halves.result.wgsl).toContain('acc = (acc + 1.0);');
  });

  it('calls a local function of the body after the block that shadows it', () => {
    agrees(
      program(
        '',
        'const g = (y: f32): f32 => y + 1.;\nlet acc = 0.;\n' +
          '{ const g = (y: f32): f32 => y * 2.; acc = g(x); }\nreturn acc + g(x);',
      ),
    );
  });

  it('calls an untyped local function of the body after the block that shadows it', () => {
    agrees(
      program(
        '',
        'const g = (y) => y + 1.;\nlet acc = 0.;\n' +
          '{ const g = (y) => y * 2.; acc = g(x); }\nreturn acc + g(x);',
      ),
    );
  });

  it('keeps two sibling blocks that each declare a function of one name apart', () => {
    agrees(
      program(
        '',
        'let acc = 0.;\n{ const g = (y: f32): f32 => y * 2.; acc = g(x); }\n' +
          '{ const g = (y: f32): f32 => y * 3.; acc = acc + g(x); }\nreturn acc;',
      ),
    );
  });

  it('keeps two sibling blocks of untyped functions of one name apart', () => {
    agrees(
      program(
        '',
        'let acc = 0.;\n{ function g(y) { return y * 2.; } acc = g(x); }\n' +
          '{ function g(y) { return y * 3.; } acc = acc + g(x); }\nreturn acc;',
      ),
    );
  });

  it('reads the innermost of nested blocks, then each outer one again', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\n{\n  const g = (y: f32): f32 => y * 2.;\n' +
          '  { const g = (y: f32): f32 => y * 3.; acc = g(x); }\n' +
          '  acc = acc + g(x);\n}\nreturn acc + g(x);',
      ),
    );
  });

  it('reads the function of a loop body only in that body', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\nfor (let i = 0; i < 3; i++) {\n' +
          '  const g = (y: f32): f32 => y * 2.;\n  acc = acc + g(x);\n}\nreturn acc + g(x);',
      ),
    );
  });

  it('reads the function of an if branch only in that branch', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\nif (x > 0.) { function g(y: f32): f32 { return y * 4.; } acc = g(x); }\n' +
          'return acc + g(x);',
      ),
    );
  });

  it('calls a block function declaration before it, as TypeScript hoists it', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\n{ acc = g(x); function g(y: f32): f32 { return y * 2.; } }\n' +
          'return acc + g(x);',
      ),
    );
  });

  it('passes the captures of a block function that shadows a module function', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\nconst k = x + 1.;\n' +
          '{ const s = x * 3.; const g = (y: f32): f32 => y * k + s; acc = g(x); }\n' +
          'return acc + g(x);',
      ),
    );
  });

  it('writes a variable around it from a block function, then calls the outer one', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\n{ function g(y: f32): f32 { acc = acc + y; return acc; } g(x); g(x); }\n' +
          'return acc + g(x);',
      ),
    );
  });

  it('lets a function declared inside a block call a sibling of that block', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\n{\n  const g = (y: f32): f32 => y * 2.;\n' +
          '  const k = (y: f32): f32 => g(y) + 1.;\n  acc = k(x);\n}\nreturn acc + g(x);',
      ),
    );
  });

  it('keeps a local function of the body, read by a function of a block, the outer one', () => {
    agrees(
      program(
        OUTER_TYPED,
        'const k = (y: f32): f32 => g(y) + 10.;\nlet acc = 0.;\n' +
          '{ const g = (y: f32): f32 => y * 2.; acc = g(x) + k(x); }\nreturn acc;',
      ),
    );
  });

  it('calls a block function that calls itself', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\n{\n  function g(y: f32): f32 { return y > 4. ? y : g(y + 1.); }\n' +
          '  acc = g(x - 3.);\n}\nreturn acc + g(x);',
      ),
    );
  });

  it('reads the function of a switch case only in that switch', () => {
    agrees(
      program(
        OUTER_TYPED,
        'let acc = 0.;\nswitch (i32(x)) {\n  case 5: {\n' +
          '    const g = (y: f32): f32 => y * 2.;\n    acc = g(x);\n    break;\n  }\n' +
          '  default:\n    acc = 7.;\n}\nreturn acc + g(x);',
      ),
    );
  });

  it('copies a function that takes a function with the names around its declaration', () => {
    agrees(
      program(
        '',
        'const k = (y: f32): f32 => y + 1.;\n' +
          'const app = (f: (y: f32) => f32, y: f32): f32 => f(y) + k(y);\nlet acc = 0.;\n' +
          '{ const k = (y: f32): f32 => y * 100.; acc = app((z: f32): f32 => z, x) + k(x); }\n' +
          'return acc;',
      ),
    );
  });

  it('copies a function that takes a function with the captures of its own callees', () => {
    agrees(
      program(
        '',
        'const a = x + 1.;\nfunction k(y: f32): f32 { return y + a; }\n' +
          'function app(f: (y: f32) => f32, y: f32): f32 { return f(y) + k(y); }\n' +
          'let acc = 0.;\n{\n  const b = x * 7.;\n  function k(y: f32): f32 { return y * b; }\n' +
          '  acc = app((z: f32): f32 => z, x) + k(x);\n}\nreturn acc;',
      ),
    );
  });

  it('copies a function that takes a function, called from a local that shadows its callee', () => {
    agrees(
      program(
        '',
        'const k = (y: f32): f32 => y + 1.;\n' +
          'const app = (f: (y: f32) => f32, y: f32): f32 => f(y) + k(y);\n' +
          'const m = (y: f32): f32 => {\n  const k = (z: f32): f32 => z * 100.;\n' +
          '  return app((z: f32): f32 => z, y) + k(y);\n};\nreturn m(x);',
      ),
    );
  });
});
