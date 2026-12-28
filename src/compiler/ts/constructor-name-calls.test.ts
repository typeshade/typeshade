// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { callFunction, makeCtx } from '../../core/debug/interp.js';
import { drain } from '../../core/debug/interp/drain.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt } from '../../core/passes/opt/index.js';
import { proveKernels } from '../../core/passes/parallel-loop.js';
import { agrees, ramp, zeros } from '../../testing/kernel-agreement.js';
import { bothHalves, bothRefuse, bothTake, type BothHalves } from '../../testing/both-halves.js';
import { typescriptValue } from '../../testing/typescript-value.js';

const program = (body: string): string => `"use typeshade";\n${body}\n`;

function engineValues({ result }: BothHalves, args: readonly number[]): unknown[] {
  return (['O0', 'O1', 'O2'] as const).flatMap((level) => {
    const at = optimizeAt(result.module, level);
    const g = at.funcs.find((f) => f.name === 'g')!;
    return [
      compileModule(at).fns['g']!(...args),
      compileModuleJs(at).fns['g']!(...args),
      drain(callFunction(g, [...args], undefined, makeCtx(at, false))),
    ];
  });
}

function gives(source: string, args: readonly number[], want: number): BothHalves {
  const halves = bothTake(source);
  expect(typescriptValue(source, 'g', args)).toBe(want);
  expect(engineValues(halves, args)).toEqual(Array(9).fill(want));
  return halves;
}

const FAMILY = ['f32', 'i32', 'u32', 'bool', 'f64', 'vec2', 'vec3f', 'vec4u', 'mat2', 'mat3x2f'];

describe('a call reaches the function declared under a constructor name (change 0206)', () => {
  it.each([...FAMILY, 'array'])('%s, with a run-time argument that a cast would change', (name) => {
    const halves = gives(
      program(
        `function ${name}(x: f32): f32 { return x + 1.5; }\nexport function g(x: f32): f32 { return ${name}(x); }`,
      ),
      [2.25],
      3.75,
    );
    expect(halves.hover(`${name}(x);`)).toContain(`function ${name}(x: f32): f32`);
  });

  it.each([
    [
      'a const arrow after its use',
      'export function g(x: f32): f32 { return f32(x); }\nconst f32 = (x: f32): f32 => x + 1.;',
    ],
    [
      'a namespace, inside it',
      'namespace N { export function f32(x: f32): f32 { return x + 1.; } export function h(x: f32): f32 { return f32(x); } }\nexport function g(x: f32): f32 { return N.h(x); }',
    ],
    [
      'a namespace, by its member',
      'namespace N { export function f32(x: f32): f32 { return x + 1.; } }\nexport function g(x: f32): f32 { return N.f32(f32(x)); }',
    ],
    [
      'a local function',
      'export function g(x: f32): f32 { const f32 = (a: f32): f32 => a + 1.; return f32(x); }',
    ],
    [
      'a parameter',
      'function ap(f32: (a: f32) => f32, x: f32): f32 { return f32(x); }\nexport function g(x: f32): f32 { return ap((a) => a + 1., x); }',
    ],
    [
      'a generic function',
      'function f32<T>(x: T): T { return x; }\nexport function g(x: f32): f32 { return f32(x) + 1.; }',
    ],
    [
      'a function with no parameter',
      'function f32(): f32 { return 3.; }\nexport function g(x: f32): f32 { return f32() + x - 2.; }',
    ],
  ])('declared as %s', (_name, body) => {
    gives(program(body), [2], 3);
  });

  const MAKES =
    'function zz(x: i32): i32 { return x; }\nfunction mk(): (x: i32) => i32 { return zz; }\n';
  const HOLDERS: readonly (readonly [string, string])[] = [
    ['a call that gives it', 'const NAME = mk();'],
    ['a choice', 'const NAME = x > 0 ? zz : zz;'],
    ['a parenthesis', 'const NAME = (zz);'],
    ['an assertion', 'const NAME = zz as (x: i32) => i32;'],
    ['a satisfies', 'const NAME = zz satisfies (x: i32) => i32;'],
    ['a non-null assertion', 'const NAME = zz!;'],
    ['a list pattern', 'const [NAME] = [zz];'],
    ['a written type', 'const NAME: (x: i32) => i32 = mk();'],
  ];
  const READS = [
    'return Math.abs(NAME(-2147483648)) + x;',
    'return NAME(7) / 2 > 3 ? 1 : 0;',
    'const a = NAME(7) / 2; return a * 2;',
    'let s = 0; for (let i = NAME(0); i < NAME(7) / 2; i++) { s += i; } return s;',
  ];
  it.each(HOLDERS)(
    'a local constant that takes a function from %s reads as any name',
    (_n, held) => {
      for (const read of READS) {
        const named = (name: string): BothHalves =>
          bothHalves(
            program(
              `${MAKES}export function g(x: i32): i32 { ${held} ${read} }`.replaceAll('NAME', name),
            ),
          );
        const [cast, plain] = [named('i32'), named('q')];
        const codes = (h: BothHalves): unknown => h.result.diagnostics.map((d) => d.code);
        expect(codes(cast), `${held} ${read}`).toEqual(codes(plain));
        if (plain.compiler.length === 0)
          expect(engineValues(cast, [0])).toEqual(engineValues(plain, [0]));
      }
    },
  );

  it('a function expression that calls itself by such a name is refused, as by any name', () => {
    const own = (name: string): string =>
      program(
        `const a = function ${name}(v: f32): f32 { return v > 5. ? v : ${name}(v + 1.) + 1.; };\nexport function g(x: f32): f32 { return a(x); }`,
      );
    bothRefuse(
      own('q'),
      'TS8004',
      'Unknown function "q". Declare it in this file, or import it from another shader module.',
    );
    bothRefuse(
      own('f32'),
      'TS8004',
      'Unknown function "f32". Declare it in this file, or import it from another shader module.',
    );
  });

  it.each(['q', 'sin', 'f32', 'vec3'])(
    'a function expression that its own variable %s holds calls itself',
    (name) => {
      const own = `const ${name} = function ${name}(n: i32): i32 { return n <= 1 ? 1 : n * ${name}(n - 1); };`;
      const nested = `const ${name} = function ${name}(n: i32): i32 { const h = (m: i32): i32 => m <= 1 ? 1 : m * ${name}(m - 1); return h(n); };`;
      const ENTRY =
        '@fragment export function main(): vec4 { const n = g(5); return vec4(n > 0 ? 1. : 0.); }';
      const g = (body: string): string => `export function g(x: i32): i32 { ${body} }`;
      for (const body of [
        `${own}\n${g(`return ${name}(x);`)}`,
        `${nested}\n${g(`return ${name}(x);`)}`,
        g(`${own} return ${name}(x);`),
        `namespace N { export ${own} }\n${g(`return N.${name}(x);`)}`,
      ])
        gives(program(`${body}\n${ENTRY}`), [5], 120);
    },
  );

  it.each(['a * NAME(2.)', 'a / NAME(2.)', 'Math.pow(a, NAME(2.))'])(
    'the emulated double reads no literal in %s where a function takes the call',
    (value) => {
      const wgslOf = (name: string): string =>
        bothTake(
          program(
            `function NAME(x: f64): f64 { return x * 3.; }\nexport function g(a: f64): f32 { return Math.fround(${value}); }`.replaceAll(
              'NAME',
              name,
            ),
          ),
        ).result.wgsl!.replaceAll(new RegExp(`\\b${name}_?\\d*\\(`, 'g'), 'called(');
      expect(wgslOf('f64')).toContain('called(');
      expect(wgslOf('f64')).toBe(wgslOf('q'));
    },
  );

  it.each(['dpdx(Math.fround(d * uv.x))', 'fwidth(Math.fround(d * uv.x))'])(
    'takes %s under a condition beside a declared f64 that writes',
    (value) => {
      for (const name of ['q', 'f64'])
        bothTake(
          program(
            `let calls = 0.;\nfunction ${name}(n: f64): f64 { calls += 1.; return n; }\n@fragment export function main(uv: location<0, vec2>): vec4 { const d: f64 = 0.5; if (uv.x > 0.5) { const z = ${value}; return vec4(z); } return vec4(0.); }\nexport function g(a: f64): f64 { return ${name}(a); }`,
          ),
        );
    },
  );

  it('picks the overload that the argument fits', () => {
    gives(
      program(
        'function f32(x: f32): f32;\nfunction f32(x: f32, y: f32): f32;\nfunction f32(x: f32, y: f32 = 10.): f32 { return x + y; }\nexport function g(x: f32): f32 { return f32(x) + f32(x, 1.); }',
      ),
      [2],
      15,
    );
  });

  it.each([
    ['f32(x, x)', '"f32" expects 1 argument(s), got 2.'],
    ['f32()', '"f32" expects 1 argument(s), got 0.'],
    ['f32<f32>(x)', '"f32" takes 0 type argument(s), got 1.'],
  ])('refuses %s, and never falls back to the constructor', (call, sentence) => {
    bothRefuse(
      program(
        `function f32(x: f32): f32 { return x + 1.; }\nexport function g(x: f32): f32 { return ${call}; }`,
      ),
      'TS8019',
      sentence,
    );
  });

  it('refuses the arguments of a constructor for a function that takes one', () => {
    bothRefuse(
      program(
        'function vec3(x: f32): vec3f { return vec3f(x, x, x); }\nexport function g(): vec3f { return vec3(1., 2., 3.); }',
      ),
      'TS8019',
      '"vec3" expects 1 argument(s), got 3.',
    );
    bothRefuse(
      program(
        'function array(x: f32): f32 { return x; }\nexport function g(): f32 { return array<f32, 2>(2., 5.); }',
      ),
      'TS8019',
      '"array" takes 0 type argument(s), got 2.',
    );
  });

  it('reads a call inside the function of the name as a call of itself', () => {
    const halves = bothTake(
      program(
        'function f32(x: f32): f32 { return x > 3. ? x : f32(x + 1.) * 2.; }\nexport function g(x: f32): f32 { return f32(x); }',
      ),
      {
        allowedWarnings: ['Backend emit failed: the module has a checked cast or a recursive call'],
      },
    );
    expect(halves.result.eval('g', [2])).toBe(16);
  });

  it('keeps a value by its type, whatever a function of that name does', () => {
    gives(
      program(
        'type Pair = { a: f32; b: i32 };\nfunction f32(x: f32): f32 { return x + 1.; }\nfunction i32(x: i32): i32 { return x + 1; }\nexport function g(x: f32): f32 { const p: Pair = { a: x, b: 2 }; let n: i32 = p.b; n += 1; return n === 3 ? p.a : 0.; }',
      ),
      [2],
      2,
    );
  });
});

describe('the conversions that the compiler writes keep the builtin beside the declaration', () => {
  it.each([
    ['Math.fround', 'f32', 'f32', 'const i = 3 | 0; return Math.fround(i) + f32(x);', 103],
    [
      'a loop counter in a float sum',
      'f32',
      'f32',
      'let s = 0.; for (let i = 0; i < 4; i++) { s += i * x; } return s + f32(x);',
      100,
    ],
    ['a shift amount', 'u32', 'i32', 'const n = i32(x); return (1 << n) + u32(1);', 101],
    [
      'an index',
      'u32',
      'i32',
      'const xs: array<i32, 3> = [5, 6, 7]; const n = i32(x) + 2; return xs[n] + u32(1);',
      107,
    ],
  ])('%s', (_name, name, type, body, want) => {
    gives(
      program(
        `function ${name}(x: ${type}): ${type} { return ${type === 'f32' ? '100. + x - x' : '99 + x'}; }\nexport function g(x: f32): ${type} { ${body} }`,
      ),
      [0],
      want,
    );
  });
});

describe('a function that converts under the name of the conversion', () => {
  it('reaches the builtin by another spelling of it', () => {
    gives(
      program(
        'function f32(x: i32): f32 { return Math.fround(x) * 2.; }\nexport function g(x: f32): f32 { return f32(3) + x; }',
      ),
      [1],
      7,
    );
  });
});

describe('the name decides nothing else: each program is the one with the function q', () => {
  const renamed = (text: string, name: string): string =>
    text
      .replaceAll(`${name}_(`, 'q(')
      .replaceAll(`"${name}"`, '"q"')
      .replaceAll(`"${name}(`, '"q(')
      .replaceAll(`[${name}(`, '[q(');
  const F = 'function q(x: f32): f32 { return x + 1.5; }\n';
  const I = 'function q(x: i32): i32 { return x + 1; }\n';
  const U = 'function q(x: u32): u32 { return x / 2 + 1; }\n';
  const g = (parameter: string, result: string, body: string): string =>
    `export function g(x: ${parameter}): ${result} { ${body} }`;
  const PROGRAMS: readonly (readonly [string, string, number])[] = [
    ['a shift amount', I + g('i32', 'i32', 'return (x << q(1)) + (1 << q(2));'), 5],
    [
      'a loop step and bound',
      I +
        g(
          'i32',
          'i32',
          'let s = 0; for (let i = q(0); i < q(9); i += q(1)) { s += i; } return s + x;',
        ),
      5,
    ],
    [
      'a case label',
      I +
        g(
          'i32',
          'i32',
          'switch (x) { case q(4): return 10; case q(1): return 20; default: return 30; }',
        ),
      5,
    ],
    ['an integer division', I + g('i32', 'i32', 'return q(x) / 2 + q(7 / 2);'), 5],
    ['a division of a float', F + g('f32', 'f32', 'return q(x) / 2 + 7 / q(x) + q(1 / 2);'), 5],
    [
      'a select',
      F + g('f32', 'f32', 'return select(q(x), q(1.), x > 1.) + (x > 9. ? q(2.) : q(x));'),
      5,
    ],
    [
      'an array index',
      I +
        g(
          'i32',
          'f32',
          'const a: array<f32, 8> = [1., 2., 3., 4., 5., 6., 7., 8.]; return a[q(x)] + a[q(1)];',
        ),
      5,
    ],
    ['a module constant', `const K = q(3);\n${I}${g('i32', 'i32', 'return K + x;')}`, 5],
    [
      'a field with no type',
      `${F}class P { b = q(2.); }\n${g('f32', 'f32', 'const p = new P(); return p.b + x;')}`,
      5,
    ],
    ['a value past the i32 range', U + g('u32', 'u32', 'return q(3000000000) + x;'), 5],
    ['a comparison', U + g('u32', 'i32', 'return q(x) === 3 ? 1 : 0;'), 5],
    ['a held value with no type', I + g('i32', 'i32', 'let j = 2; j = q(j); return j + x;'), 5],
    [
      'a kernel index',
      `${U}export function f(xs: array<f32>) { for (let i = 0; i < xs.length; i++) { xs[q(i)] = 1.; } }`,
      0,
    ],
    [
      'a kernel bound',
      `${U}export function f(xs: array<f32>) { for (let i = 0; i < q(xs.length); i++) { xs[i] = 1.; } }`,
      0,
    ],
    [
      'a store after a kernel loop',
      `${U}export function f(xs: array<f32>, n: u32) { for (let i = 0; i < xs.length; i++) { xs[i] = 1.; } xs[q(n)] = 5.; }`,
      0,
    ],
  ];
  const facts = (body: string, arg: number, name: string) => {
    const source = program(body.replace(/\bq\(/g, `${name}(`));
    const halves = bothHalves(source);
    const ok = halves.compiler.length === 0;
    const runs = ok && body.includes('function g(');
    return {
      compiler: halves.result.diagnostics.map((d) => renamed(`${d.code}: ${d.message}`, name)),
      editor: halves.editor.map((d) => renamed(d, name)),
      values: runs ? engineValues(halves, [arg]) : [],
      typescript: runs ? typescriptValue(source, 'g', [arg]) : undefined,
      loops: ok ? proveKernels(halves.result.module).map((p) => p.loops.map((l) => l.ok)) : [],
      wgsl: renamed(halves.result.wgsl ?? '', name),
    };
  };

  describe.each(['f32', 'i32', 'u32', 'vec3', 'array'])('%s', (name) => {
    it.each(PROGRAMS)('in %s', (_what, body, arg) => {
      expect(facts(body, arg, name)).toEqual(facts(body, arg, 'q'));
    });
  });
});

describe('a kernel loop agrees on each tier', () => {
  it.each([
    [
      'a call in the element',
      'function f32(x: f32): f32 { return x * 2.5 + 1.; }\nexport function f(xs: array<f32>, ys: array<f32>) { for (let i = 0; i < xs.length; i++) { xs[i] = f32(ys[i]); } }',
    ],
    [
      'a call beside the conversions of the index',
      'function u32(x: u32): u32 { return x + 3; }\nfunction i32(x: i32): i32 { return x - 1; }\nexport function f(xs: array<f32>, ys: array<f32>) { for (let i = 0; i < xs.length; i++) { xs[i] = ys[i] + i * 0.5; } }',
    ],
  ])('%s', (_name, body) => {
    agrees(body, [zeros(70), ramp(70, 1.5)]);
  });
});

describe('the neighbours keep the constructor', () => {
  it.each([
    ['no declaration', ''],
    ['a function of another name', 'function f(x: f32): f32 { return x + 1.; }\n'],
    ['a field of the name', 'class P { f32: f32 = 1.; }\n'],
    ['a method of the name', 'class P { f32(x: f32): f32 { return x + 1.; } }\n'],
    [
      'a member of a namespace',
      'namespace N { export function f32(x: f32): f32 { return x + 1.; } }\n',
    ],
    [
      'a local of another function',
      'function h(x: f32): f32 { const f32 = (a: f32): f32 => a + 1.; return f32(x); }\n',
    ],
  ])('beside %s', (_name, before) => {
    gives(program(`${before}export function g(x: f32): f32 { return f32(i32(x)); }`), [2.75], 2);
  });
});
