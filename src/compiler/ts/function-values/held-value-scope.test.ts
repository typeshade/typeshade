// Verifies: Rule 8.17
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

function typescriptValue(source: string, fn: string, args: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
      },
    }),
  ).outputText;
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

  const INNER = 'function k(y: f32): f32 { return y * 7.; }';
  const bodies: readonly (readonly [string, string])[] = [
    [
      'calls the held value before the hoisted block function is declared',
      `const cb = k;\n{ const r = cb(x) + k(x); ${INNER} return r; }`,
    ],
    [
      'calls the held value in a switch case block',
      `const cb = k;\nswitch (i32(x)) { case 5: { ${INNER} return cb(x) + k(x); } default: return 0.; }`,
    ],
    [
      'calls the held value in a loop body',
      `const cb = k;\nlet acc = 0.;\nfor (let i = 0; i < 2; i++) { ${INNER} acc = acc + cb(x) + k(x); }\nreturn acc;`,
    ],
    [
      'calls a let reassigned in the block, inside and after it',
      `let cb = k;\nlet acc = cb(x);\n{ ${INNER} acc = acc + cb(x) * 10.; cb = k; acc = acc + cb(x) * 100.; }\nreturn acc + cb(x) * 1000.;`,
    ],
    [
      'calls a value held in an array element inside the block',
      `const fs = [k, k];\n{ ${INNER} return fs[0](x) + k(x); }`,
    ],
    [
      'calls the held value when the inner function captures a local',
      'const m = 3.;\nconst cb = k;\n{ function k(y: f32): f32 { return y * m; } return cb(x) + k(x); }',
    ],
    [
      'calls the held value from a function declared in the block',
      'const cb = k;\n{ function k(y: f32): f32 { return cb(y) * 7.; } return k(x); }',
    ],
  ];
  for (const [title, body] of bodies) {
    it(title, () => {
      agrees(program(OUTER_TYPED, body));
    });
  }

  it('calls a held void value inside the block', () => {
    agrees(
      program(
        '',
        'let acc = 0.;\nfunction k(y: f32): void { acc = acc + y; }\nconst cb = k;\n' +
          '{ function k(y: f32): void { acc = acc + y * 7.; } cb(x); k(x); }\nreturn acc;',
      ),
    );
  });

  it('gives the oracle value in the WGSL and the GLSL of a two-member switch', () => {
    const halves = bothTake(
      `"use typeshade"\n${OUTER_TYPED}\n@fragment\nexport function fs(uv: location<0, vec2>): location<0, vec4> {\n` +
        '  const a = k;\n  { function k(y: f32): f32 { return y * 7.; }\n' +
        '    const b = uv.x > 0.5 ? k : a;\n    return vec4(a(uv.x), b(uv.y), 0., 1.); }\n}\n',
    );
    for (const emit of [halves.result.wgsl, halves.result.glsl?.fragment ?? '']) {
      expect(emit).toContain('_mr_0 = (uv.x + 1.0);');
      expect(emit).toContain('_mr_1 = (uv.y * 7.0);');
      expect(emit).toContain('_mr_1 = (uv.y + 1.0);');
    }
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
