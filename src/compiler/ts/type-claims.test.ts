import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const file = (head: string, body: string) => `"use typeshade"
${head}@fragment export function fs(): vec4 {
${body}
}
`;
const agree = (r: ReturnType<typeof compile>, expected: number[]): void => {
  for (const make of [compileModule, compileModuleJs]) {
    expect(make(r.module).fns['fs']!(), make.name).toEqual(expected);
  }
};

describe('a claim about a type emits what its operand emits', () => {
  it('as const, an assertion in both spellings, satisfies, and the non-null one', () => {
    const r = compile(
      file(
        `class P {
  x: f32
  y: f32
}
const K = 3. as const
`,
        `  const half = 0.5 as f32
  const v = <vec2>vec2(1., 2.)
  const p = { x: 1., y: 2. } satisfies P
  return vec4(K * half, p.x, p.y, v.y)`,
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('const K: f32 = 3.0;');
    expect(r.wgsl).not.toContain('as');
    expect(r.wgsl).not.toContain('satisfies');
    agree(r, [1.5, 1, 2, 2]);
  });

  it('a non-null assertion on a binding read', () => {
    const r = compile(
      `"use typeshade";
class P {
  x: f32;
}
declare const u: uniform<P>;
@fragment export function fs(): vec4 {
  return vec4(u!.x, 0., 0., 1.);
}
`,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('return vec4<f32>(u.x, 0.0, 0.0, 1.0);');
  });

  it('a claim of a type the operand does not have is refused, with the conversion to write', () => {
    expect(errorsOf(file('', `  const k = 0.5 as i32\n  return vec4(f32(k), 0., 0., 1.)`))[0]).toBe(
      `${TS_CODES.TYPE_MISMATCH} "as" states a type, it does not convert: "0.5 as i32" is f32, not i32. Write i32(...) to convert, or drop the "as".`,
    );
    expect(
      errorsOf(
        file(
          'class Nope {\n  a: f32;\n}\n',
          `  const k = 0.5 as Nope\n  return vec4(k, 0., 0., 1.)`,
        ),
      )[0],
    ).toContain('is f32, not Nope');
    expect(errorsOf(file('', `  const k = 0.5 as Nope\n  return vec4(k, 0., 0., 1.)`))[0]).toBe(
      `${TS_CODES.UNKNOWN_TYPE} Unknown type "Nope". Declare it in this file, or import it from another shader module.`,
    );
  });
});

describe('a claim, and a unary plus, leave a number what it is beside a typed value (Rules 5.2, 5.3)', () => {
  const program = (statement: string): string => `"use typeshade";
const STEP = 0.1;
function widen(x: f64): f64 { return x; }
export function t(x: f64, y: f32, n: i32, u: u32): f64 {
  let s = f64(0.);
  for (let i = 0; i < 4; i++) { ${statement} }
  return s;
}`;
  const CLAIMS = [
    (e: string, type: string): string => `(${e} as ${type})`,
    (e: string, type: string): string => `(<${type}>(${e}))`,
    (e: string): string => `(${e})!`,
    (e: string): string => `+(${e})`,
  ];

  it.each([
    ['i * 0.1', 'f32'],
    ['0.1', 'f32'],
    ['3. * STEP', 'f32'],
    ['f32(0.1)', 'f32'],
    ['f32(0.1) * 3.', 'f32'],
    ['y * 0.1', 'f32'],
  ])('%s emits the same beside a double, with a claim and without', (operand, type) => {
    for (const place of [
      (e: string): string => `s += x + ${e};`,
      (e: string): string => `s += ${e};`,
      (e: string): string => `s += max(x, ${e});`,
      (e: string): string => `s += x < ${e} ? 1. : 0.;`,
    ]) {
      const { wgsl } = bothTake(program(place(`(${operand})`))).result;
      for (const claim of [...CLAIMS, (e: string): string => `(${e} satisfies number)`]) {
        const written = place(claim(operand, type));
        expect(bothTake(program(written)).result.wgsl, written).toBe(wgsl);
      }
    }
  });

  it.each([
    [
      'const q: f64 = @; s += q;',
      'f32(0.1)',
      'f32',
      'let/const q f64 and f32. An f32 is not widened here; convert it with f64(x).',
    ],
    [
      'let q = y; q += @;',
      'i32(3)',
      'i32',
      '+= f32 and i32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    ],
    [
      'let q = n; q += @;',
      'u32(3)',
      'u32',
      '+= i32 and u32 — WGSL has no implicit integer conversion. Cast one side: i32(…) or u32(…), e.g. a + i32(b).',
    ],
    [
      'const q = u + @;',
      'i32(3) + 1',
      'i32',
      '+ u32 and i32 — WGSL has no implicit integer conversion. Cast one side: u32(…) or i32(…), e.g. a + u32(b).',
    ],
  ])('a conversion under it keeps the type it states: %s with %s', (place, operand, type, why) => {
    for (const claim of [(e: string): string => `(${e})`, ...CLAIMS]) {
      const written = place.replace('@', claim(operand, type));
      bothRefuse(program(written), 'TS8003', `Type mismatch: cannot ${why}`);
    }
  });
});

describe('a module const takes the struct its annotation names', () => {
  it('resolves the object literal, nested, on both targets and both CPU paths', () => {
    const r = compile(
      file(
        `class Inner {
  a: f32
}
class Outer {
  i: Inner
  k: f32
}
const O: Outer = { i: { a: 2. }, k: 3. }
`,
        `  return vec4(O.i.a, O.k, 0., 1.)`,
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('const O: Outer = Outer(Inner(2.0), 3.0);');
    expect(r.glsl?.fragment).toContain('const Outer O = Outer(Inner(2.0), 3.0);');
    agree(r, [2, 3, 0, 1]);
  });

  it('the annotation decides between two structs of one shape', () => {
    const r = compile(
      file(
        `class A {
  x: f32
  y: f32
}
class B {
  x: f32
  y: f32
}
const Q: B = { x: 3., y: 4. }
function useA(a: A): f32 {
  return a.x
}
`,
        `  return vec4(Q.x, Q.y, useA({ x: 1., y: 2. }), 1.)`,
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('const Q: B = B(3.0, 4.0);');
    agree(r, [3, 4, 1, 1]);
  });
});
