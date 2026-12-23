// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import { builtinDeclarationSentence } from './type-map/builtin-declarations.js';

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const FS = (body: string) => `@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;
const file = (head: string, body: string) => `"use typeshade"\n${head}${FS(body)}`;

const signature = (source: string | ReturnType<typeof compile>, name: string): string => {
  const r = typeof source === 'string' ? compile(source) : source;
  const f = r.module.funcs.find((x) => x.name === name);
  expect(f, name).toBeDefined();
  return JSON.stringify([f!.params.map((p) => p.type), f!.ret]);
};

describe('a type alias is another name for its target', () => {
  it('names a scalar, a vector and a bool vector, in a parameter and a return', () => {
    const source = file(
      `type Meters = f32
type Color = vec3
type Mask = vec3b
function half(m: Meters): Meters {
  return m * 0.5
}
function dim(c: Color): Color {
  return c * 0.5
}
function lit(m: Mask): bool {
  return any(m)
}
`,
      `  const c = dim(vec3(1., 1., 1.))
  return vec4(c * half(2.), select(0., 1., lit(vec3b(true, false, false))))`,
    );
    const r = compile(source);
    expect(r.diagnostics).toEqual([]);
    for (const [name, written] of [
      ['half', 'function half(m: f32): f32 {\n  return m * 0.5\n}\n'],
      ['dim', 'function dim(c: vec3): vec3 {\n  return c * 0.5\n}\n'],
      ['lit', 'function lit(m: vec3b): bool {\n  return any(m)\n}\n'],
    ] as const) {
      const target = file(written, `  return vec4(1.)`);
      expect(signature(source, name), name).toBe(signature(target, name));
    }
    expect(r.wgsl).not.toContain('struct Meters');
    expect(r.wgsl).not.toContain('struct Color');
  });

  it('names an array, a struct, and a lowercase name; and a chain of aliases resolves', () => {
    const arr = compile(
      file(
        `type Grid = array<f32, 3>\n`,
        `  const g: Grid = [1., 2., 3.]\n  return vec4(g[1], g[u32(uv.x)], 0., 1.)`,
      ),
    );
    expect(arr.diagnostics).toEqual([]);
    expect(arr.wgsl).toContain('array<f32, 3>');
    const st = compile(
      file(
        `class P {
  x: f32
  y: f32
}
type Point = P
function first(p: Point): f32 {
  return p.x
}
`,
        `  return vec4(first({ x: 1., y: 2. }), 0., 0., 1.)`,
      ),
    );
    expect(st.diagnostics).toEqual([]);
    expect(signature(st, 'first')).toBe(
      signature(
        file(
          'class P {\n  x: f32\n  y: f32\n}\nfunction first(p: P): f32 {\n  return p.x\n}\n',
          '  return vec4(1.)',
        ),
        'first',
      ),
    );
    const lower = compile(
      file(
        `type meters = f32\ntype far = meters\nfunction half(m: far): far {\n  return m * 0.5\n}\n`,
        `  return vec4(half(2.), 0., 0., 1.)`,
      ),
    );
    expect(lower.diagnostics).toEqual([]);
    expect(signature(lower, 'half')).toBe(
      signature(
        file('function half(m: f32): f32 {\n  return m * 0.5\n}\n', '  return vec4(1.)'),
        'half',
      ),
    );
  });

  it('stands wherever a type stands: a binding, a class field, a module const', () => {
    const r = compile(
      file(
        `type Meters = f32
class C {
  d: Meters
}
type Conf = C
declare const u: uniform<Conf>
const UNIT: Meters = 1.
`,
        `  return vec4(u.d * UNIT, 0., 0., 1.)`,
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('  d: f32,');
    expect(r.wgsl).toContain('var<uniform> u: C;');
    expect(r.wgsl).toContain('const UNIT: f32 = 1.0;');
  });

  it('an object-type alias is still a struct', () => {
    const r = compile(
      file(
        `type P = {
  x: f32
  y: f32
}
function mid(p: P): f32 {
  return (p.x + p.y) * 0.5
}
`,
        `  return vec4(mid({ x: 1., y: 2. }), 0., 0., 1.)`,
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('struct P {');
  });

  it('a module refuses an alias of another type under a builtin name (change 0217)', () => {
    bothRefuse(
      file(
        `type vec3 = f32\nfunction f(v: vec3): f32 {\n  return v\n}\n`,
        `  return vec4(f(1.), 0., 0., 1.)`,
      ),
      'TS8099',
      builtinDeclarationSentence('vec3'),
    );
  });

  it('a builtin name still wins over an alias in a file with no import or export', () => {
    const { result: shadow, editor } = bothHalves(
      '"use typeshade"\ntype vec3 = f32\nfunction f(v: vec3): f32 {\n  return v.x\n}\n',
    );
    expect(shadow.diagnostics).toEqual([]);
    expect(editor).toEqual(["typescript 2300: Duplicate identifier 'vec3'."]);
    expect(signature(shadow, 'f')).toBe(
      signature(compile('"use typeshade"\nfunction f(v: vec3): f32 {\n  return v.x\n}\n'), 'f'),
    );
  });

  it('an unused host-shaped alias stays invisible', () => {
    expect(
      errorsOf(
        file(
          `type Config = { seed: number }\ntype Params = Config\n`,
          `  return vec4(1., 0., 0., 1.)`,
        ),
      ),
    ).toEqual([]);
  });
});

describe('what a type alias still does not do', () => {
  it('a cycle is named, with the chain', () => {
    expect(
      errorsOf(
        file(
          `type A = A\nfunction f(a: A): f32 {\n  return 1.\n}\n`,
          `  return vec4(f(1.), 0., 0., 1.)`,
        ),
      )[0],
    ).toBe(
      `${TS_CODES.UNKNOWN_TYPE} Type alias "A" is defined in terms of itself (A -> A), so it names no type.`,
    );
    expect(
      errorsOf(
        file(
          `type A = B\ntype B = A\nfunction f(a: A): f32 {\n  return 1.\n}\n`,
          `  return vec4(f(1.), 0., 0., 1.)`,
        ),
      )[0],
    ).toBe(
      `${TS_CODES.UNKNOWN_TYPE} Type alias "A" is defined in terms of itself (A -> B -> A), so it names no type.`,
    );
  });

  it('a union of two types is taken and a generic alias keeps its refusal', () => {
    expect(
      errorsOf(
        file(
          `type N = f32 | i32\nfunction f(a: N): f32 {\n  return 1.\n}\n`,
          `  return vec4(1., 0., 0., 1.)`,
        ),
      ),
    ).toEqual([]);
    expect(
      errorsOf(
        file(
          `type Box<T> = T\nfunction f(a: Box<f32>): f32 {\n  return a\n}\n`,
          `  return vec4(1., 0., 0., 1.)`,
        ),
      )[0],
    ).toContain('Type arguments are not supported yet');
  });
});

describe('an optional class field is an optional value, which a binding may not hold', () => {
  it('refuses the binding, naming the field (Rule 7.10, change 0093)', () => {
    expect(
      errorsOf(`"use typeshade"
class P {
  x: f32
  y?: f32
}
declare const u: uniform<P>
${FS(`  return vec4(u.x, 0., 0., 1.)`)}`),
    ).toEqual([
      `${TS_CODES.UNKNOWN_TYPE} "P" holds "y: f32 | undefined", a value and a flag saying whether it is there, which a local, a parameter, a function's result, a struct field or an array element may hold; a binding may not. Carry a u32 flag beside the value, "f32".`,
    ]);
  });
});
