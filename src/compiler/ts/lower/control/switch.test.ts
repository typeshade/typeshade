// Verifies: Rule 3.2
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { compileModule } from '../../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { TS_CODES } from '../../codes.js';
import { withSharedApi } from '../../program/session.js';

type Values = Record<string, (...args: readonly unknown[]) => unknown>;

function asJavaScript(source: string): Values {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
      },
    }),
  ).outputText;
  const exports: Values = {};
  new Function('exports', 'f32', 'i32', js)(exports, Math.fround, (v: number) => v | 0);
  return exports;
}

function agrees(source: string, calls: readonly (readonly number[])[]): void {
  const { module } = bothTake(source).result;
  const js = asJavaScript(source);
  for (const make of [compileModule, compileModuleJs]) {
    const cpu = make(module!).fns as Values;
    for (const args of calls) expect(cpu.t!(...args)).toBe(js.t!(...args));
  }
}

const EVERY_CLAUSE = [[0], [1], [2], [3]] as const;

const around = (above: string, clauses: string, below = 's += x;', top = ''): string =>
  `"use typeshade";\n${top}\nexport function t(k: i32): f32 {\n  ${above}\n  let s = 0.;\n` +
  `  switch (k) { ${clauses} }\n  ${below}\n  return s;\n}\n`;

const X = 'let x = 9.;';

describe('a name declared directly in a case clause ends with the switch (issue #3305)', () => {
  it('leaves the outer name to the statements after the switch, in a loop', () => {
    agrees(
      `"use typeshade";
export function t(): f32 {
  let x = 9.; let s = 0.;
  for (let i: i32 = 0; i < 2; i++) {
    switch (i) { case 0: let x = 6.; s += x; break; default: break; }
    s += x;
  }
  return s;
}
`,
      [[]],
    );
  });

  const taken: readonly (readonly [string, string])[] = [
    ['a let', around(X, 'case 0: let x = 6.; s += x; break; default: s += 1.;')],
    ['a const', around(X, 'case 0: const x = 6.; s += x; break; default: s += 1.;')],
    [
      'a written let, and a write of the outer one below',
      around(
        X,
        'case 0: let x = 6.; x += 1.; s += x; break; default: s += 1.;',
        'x += 1.; s += x;',
      ),
    ],
    [
      'a name of another type',
      around(X, 'case 0: let x: i32 = 6; s += f32(x); break; default: s += 1.;'),
    ],
    [
      'a destructured pair',
      around(
        'let x = 9.; let y = 8.;',
        'case 0: const [y, x] = [1., 2.]; s += x + y * 3.; break; default: s += 1.;',
        's += x + y * 10.;',
      ),
    ],
    [
      'the name of a parameter',
      `"use typeshade";
export function t(k: i32): f32 {
  let s = 0.;
  switch (k) { case 0: let k = 6.; s += k; break; default: s += 1.; }
  return s + f32(k);
}
`,
    ],
    [
      'the name of a module constant',
      around(
        '',
        'case 0: let x = 6.; s += x; break; default: s += 1.;',
        's += x;',
        'const x = 4.;',
      ),
    ],
    [
      'the name of a module variable',
      around(
        '',
        'case 0: let x = 6.; x += 1.; s += x; break; default: s += 1.;',
        'x = 5.; s += x;',
        'let x = 4.;',
      ),
    ],
    [
      'the name of a function',
      around(
        '',
        'case 0: let x = 6.; s += x; break; default: s += 1.;',
        's += x();',
        'function x(): f32 { return 4.; }',
      ),
    ],
    [
      'a function declaration, called in two clauses',
      around(
        '',
        'case 0: function g(): f32 { return 2.; } s += g(); break; default: s += g() + 1.;',
        's += g();',
        'function g(): f32 { return 4.; }',
      ),
    ],
    [
      'an arrow function',
      around(
        'const g = (): f32 => 4.;',
        'case 0: const g = (): f32 => 2.; s += g(); break; default: s += 1.;',
        's += g();',
      ),
    ],
    [
      'a name that a closure of its clause reads and writes',
      around(
        X,
        'case 0: let x = 6.; const g = (): f32 => { x += 2.; return x; }; s += g(); s += x; break; default: s += 1.;',
      ),
    ],
    [
      'a name beside a closure over the outer one',
      around(
        'let x = 9.; const g = (): f32 => x;',
        'case 0: let x = 6.; s += x + g(); break; default: s += 1.;',
        's += x + g();',
      ),
    ],
    [
      'a name that a closure above its declaration reads',
      around(X, 'case 0: const g = (): f32 => x; let x = 6.; s += g(); break; default: s += 1.;'),
    ],
    [
      'a name in a switch and in a switch of its clause',
      around(
        X,
        'case 0: let x = 6.; switch (k) { case 0: let x = 2.; s += x; break; default: s += 1.; } s += x; break; default: s += 1.;',
      ),
    ],
    [
      'a name in two switches',
      around(
        '',
        'case 0: let x = 6.; s += x; break; default: s += 1.;',
        'switch (k) { case 1: let x = 5.; s += x; break; default: s += 2.; } let x = 7.; s += x;',
      ),
    ],
    [
      'a clause of two labels',
      around(
        X,
        'case 0: case 1: let x = 6.; s += x; break; case 2: s += 3.; break; default: s += 1.;',
      ),
    ],
    [
      'a default above another clause',
      around(
        X,
        'case 0: s += 1.; break; default: let x = 6.; s += x; break; case 2: s += 3.; break;',
      ),
    ],
    ['a return', around(X, 'case 0: let x = 6.; return x; default: break;')],
    [
      'a block of its clause that declares the name again',
      around(X, 'case 0: let x = 6.; { let x = 1.; s += x; } s += x; break; default: s += 1.;'),
    ],
    [
      'an array',
      around(
        'let x = [1., 2.];',
        'case 0: let x = [5., 6.]; x[0] = 7.; s += x[0] + x[1]; break; default: s += 1.;',
        'x[1] += 1.; s += x[0] + x[1];',
      ),
    ],
    [
      'a second name of an object',
      around(
        'const a: P = { v: 1. }; const b: P = { v: 2. }; const x = a;',
        'case 0: const x = b; x.v = 7.; s += b.v; break; default: s += 1.;',
        'x.v += 3.; s += a.v + b.v * 10.;',
        'interface P { v: f32 }',
      ),
    ],
  ];
  for (const [form, source] of taken) {
    it(`takes ${form}`, () => agrees(source, EVERY_CLAUSE));
  }

  it('takes a continue in the clause that declares the name', () => {
    agrees(
      `"use typeshade";
export function t(): f32 {
  let x = 9.; let s = 0.;
  for (let i: i32 = 0; i < 4; i++) {
    switch (i) { case 0: let x = 6.; s += x; continue; case 1: continue; default: break; }
    s += x;
  }
  return s;
}
`,
      [[]],
    );
  });

  it('takes a switch over the tag of a union and one over a key', () => {
    agrees(
      `"use typeshade";
type S = { kind: "a"; r: f32 } | { kind: "b"; w: f32 };
function area(v: S): f32 {
  let x = 9.; let s = 0.;
  switch (v.kind) { case "a": let x = v.r; s += x; break; case "b": s += v.w; break; }
  return s + x;
}
function key(m: "a" | "b"): f32 {
  let x = 9.; let s = 0.;
  switch (m) { case "a": let x = 2.; s += x; break; case "b": s += 1.; break; }
  return s + x;
}
export function t(k: f32): f32 {
  return area({ kind: "a", r: k }) + area({ kind: "b", w: 2. }) + key("a") * 100. + key("b");
}
`,
      [[3]],
    );
  });

  it('reads a scrutinee outside the block of the clauses, and hovers each name at its type', () => {
    const source = `"use typeshade";
export function t(x: i32): f32 {
  let s = 0.;
  switch (x) { case 0: let x = 6.5; s += x; break; default: s += 1.; }
  return s + f32(x);
}
`;
    agrees(source, [[0], [1]]);
    const halves = bothTake(source);
    expect(halves.hover('x = 6.5')).toContain('x: f32');
    expect(halves.hover('x) {')).toContain('x: i32');
  });

  it('writes the same code as a clause with braces', () => {
    const clause = 'let x = 6.; s += x;';
    const wgsl = (l: string, r: string): string =>
      bothTake(around(X, `case 0: ${l} ${clause} ${r} break; default: s += 1.;`)).result.wgsl!;
    expect(wgsl('', '')).toBe(wgsl('{', '}'));
    expect(wgsl('', '')).toContain('x_1');
  });
});

describe('a read of a name of the switch where it holds no value (issue #3305)', () => {
  const elsewhere =
    '"x" is declared in another clause of this switch, and that declaration hides the outer "x" ' +
    'in every clause. TypeScript runs one clause, so "x" is not there when this clause reads it, ' +
    'and TypeScript throws. Give one of the two another name.';
  const early =
    '"x" is read before its declaration, which hides the outer "x" in the whole switch, so ' +
    'TypeScript throws here. Give one of the two another name.';
  const refused: readonly (readonly [string, string, string])[] = [
    [
      'in a clause above the one that declares it',
      'case 0: s += x; break; case 1: let x = 6.; s += x; break; default: s += 1.;',
      elsewhere,
    ],
    [
      'in a clause below the one that declares it',
      'case 0: let x = 6.; s += x; break; default: s += x;',
      elsewhere,
    ],
    [
      'in a block of a clause above',
      'case 0: if (s < 1.) { s += x; } break; case 1: let x = 6.; s += x; break; default: s += 1.;',
      elsewhere,
    ],
    [
      'in a write',
      'case 0: x = 1.; break; case 1: let x = 6.; s += x; break; default: s += 1.;',
      elsewhere,
    ],
    [
      'above its declaration in one clause',
      'case 0: s += x; let x = 6.; s += x; break; default: s += 1.;',
      early,
    ],
    [
      'in its own declaration',
      'case 0: let x: f32 = x + 1.; s += x; break; default: s += 1.;',
      early,
    ],
    [
      'above a destructured one',
      'case 0: s += x; const [x] = [6.]; s += x; break; default: s += 1.;',
      early,
    ],
  ];
  for (const [form, clauses, sentence] of refused) {
    it(`refuses it ${form}, where an outer variable has the name`, () => {
      bothRefuse(around(X, clauses), TS_CODES.UNKNOWN_NAME, sentence);
    });
    it(`refuses it ${form}, where a module variable has the name`, () => {
      bothRefuse(around('', clauses, '', 'let x = 9.;'), TS_CODES.UNKNOWN_NAME, sentence);
    });
  }

  it('refuses it in a switch of a local function, where the function around has the name', () => {
    bothRefuse(
      `"use typeshade";
export function t(k: i32): f32 {
  let x = 9.;
  const f = (): f32 => {
    let s = 0.;
    switch (k) { case 0: let x = 6.; s += x; break; default: s += x; }
    return s;
  };
  return f() + x;
}
`,
      TS_CODES.UNKNOWN_NAME,
      elsewhere,
    );
  });

  it('refuses it in the label of a clause', () => {
    bothRefuse(
      around('', 'case x: s += 5.; break; default: let x = 6.; s += x;', '', 'const x: i32 = 1;'),
      TS_CODES.UNKNOWN_NAME,
      elsewhere,
    );
  });

  it('refuses it in the label of the clause that declares it', () => {
    bothRefuse(
      around('', 'case x: let x = 6.; s += x; break; default: s += 1.;', '', 'const x: i32 = 1;'),
      TS_CODES.UNKNOWN_NAME,
      early,
    );
  });

  it('refuses it in a switch over the tag of a union', () => {
    bothRefuse(
      `"use typeshade";
type S = { kind: "a"; r: f32 } | { kind: "b"; w: f32 };
function area(v: S): f32 {
  let x = 9.; let s = 0.;
  switch (v.kind) { case "a": s += x; break; case "b": let x = v.w; s += x; break; }
  return s + x;
}
export function t(k: f32): f32 { return area({ kind: "a", r: k }) + area({ kind: "b", w: 2. }); }
`,
      TS_CODES.UNKNOWN_NAME,
      elsewhere,
    );
  });

  it('refuses the call of an outer arrow function that a clause below hides', () => {
    bothRefuse(
      around(
        'const x = (): f32 => 1.;',
        'case 0: s += x(); break; case 1: const x = (): f32 => 6.; s += x(); break; default: s += 1.;',
      ).replace('s += x;\n', '\n'),
      TS_CODES.UNKNOWN_NAME,
      elsewhere,
    );
  });

  it('refuses the call of an outer function that a clause below hides', () => {
    bothRefuse(
      around(
        '',
        'case 0: s += x(); break; case 1: const x = (): f32 => 6.; s += x(); break; default: s += 1.;',
        '',
        'function x(): f32 { return 1.; }',
      ),
      TS_CODES.UNKNOWN_NAME,
      elsewhere,
    );
  });

  const outer: readonly (readonly [string, string, string])[] = [
    ['an enum', 'enum x { A = 1 }', 'f32(x.A)'],
    ['a class', 'class x { static A: f32 = 2.; }', 'x.A'],
    ['a namespace', 'namespace x { export const A = 2.; }', 'x.A'],
  ];
  for (const [form, top, read] of outer) {
    it(`refuses a read of ${form} that the switch hides`, () => {
      const last = 'default: s += 1.;';
      bothRefuse(
        around(
          '',
          `case 0: s += ${read}; break; case 1: const x: Held = { A: 6. }; s += x.A; break; ${last}`,
          '',
          `interface Held { A: f32 } ${top}`,
        ),
        TS_CODES.UNKNOWN_NAME,
        elsewhere,
      );
      bothRefuse(
        around(
          '',
          `case 0: s += ${read}; const x: Held = { A: 6. }; s += x.A; break; ${last}`,
          '',
          `interface Held { A: f32 } ${top}`,
        ),
        TS_CODES.UNKNOWN_NAME,
        early,
      );
    });
  }

  it('refuses a read of a name of the clauses after the switch', () => {
    bothRefuse(
      around('', 'case 0: let y = 6.; s += y; break; default: s += 1.;', 's += y;'),
      TS_CODES.UNKNOWN_NAME,
      'Unknown identifier "y".',
    );
  });
});
