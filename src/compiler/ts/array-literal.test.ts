import { describe, expect, it } from 'bun:test';
import { compileTsSource } from './source-file.js';
import { compile } from './compile.js';
import { stripSpans } from '../../core/testing/strip-spans.js';
import type { Stmt } from '../../core/ir/nodes.js';
import { bothHalves, bothTake } from '../../testing/both-halves.js';

function src(body: string, ret = 'f32', params = ''): string {
  return `"use typeshade";\nexport function f(${params}): ${ret} {\n${body}\n}`;
}

function bodyOf(text: string): readonly Stmt[] {
  const r = compileTsSource(text);
  expect(r.diagnostics).toEqual([]);
  return r.funcs[r.funcs.length - 1]!.body;
}

function wgslOf(text: string): string {
  const c = compile(text);
  expect(c.diagnostics).toEqual([]);
  return c.wgsl ?? '';
}

function diagnose(text: string): string {
  const r = compileTsSource(text);
  expect(r.diagnostics.length).toBeGreaterThan(0);
  const first = r.diagnostics[0]!;
  expect(bothHalves(text).editor).toContain(`typeshade ${first.code}: ${first.message}`);
  return first.message;
}

describe('the call form types its elements', () => {
  it('emits integer literals for an i32 or u32 element type, on both targets', () => {
    expect(
      wgslOf(src('  const xs = array<i32, 3>(1, 2, 3);\n  return xs[n];', 'i32', 'n: u32')),
    ).toContain('array<i32, 3>(1, 2, 3)');
    expect(
      wgslOf(src('  const xs = array<u32, 2>(1, 2);\n  return xs[n];', 'u32', 'n: u32')),
    ).toContain('array<u32, 2>(1u, 2u)');
    expect(
      wgslOf(src('  const xs = array<i32, 2>(-1, 2);\n  return xs[n];', 'i32', 'n: u32')),
    ).toContain('array<i32, 2>(-1, 2)');
    const c = compile(`"use typeshade";
interface Out {
  color: location<0, vec4>;
}
@fragment export function fs(): Out {
  const xs = array<i32, 3>(1, 2, 3);
  const us = array<u32, 2>(4, 5);
  return { color: vec4(f32(xs[0]), f32(xs[us[1]]), f32(us[u32(xs[0])]), 1.) };
}`);
    expect(c.diagnostics).toEqual([]);
    expect(c.wgsl).toContain('array<i32, 3>(1, 2, 3)');
    expect(c.wgsl).toContain('array<u32, 2>(4u, 5u)');
    expect(c.glsl?.fragment).toContain('int[3](1, 2, 3)');
    expect(c.glsl?.fragment).toContain('uint[2](4u, 5u)');
  });

  it('builds exactly what the list builds', () => {
    const CALL = src('  const xs: array<i32, 3> = array<i32, 3>(1, 2, 3);\n  return xs[1];', 'i32');
    const LIST = src('  const xs: array<i32, 3> = [1, 2, 3];\n  return xs[1];', 'i32');
    expect(stripSpans(bodyOf(CALL))).toEqual(stripSpans(bodyOf(LIST)));
    expect(compile(CALL).eval('f')).toBe(2);
  });

  it('refuses an element the list refuses, with the same sentence', () => {
    expect(diagnose(src('  const xs = array<u32, 2>(-1, 2);\n  return xs[0];', 'u32'))).toBe(
      'array<u32, 2> element 0 must be u32, got f32. There is no implicit conversion; cast it.',
    );
    expect(diagnose(src('  const xs = array<i32, 2>(1.5, 2);\n  return xs[0];', 'i32'))).toBe(
      'array<i32, 2> element 0 must be i32, got f32. There is no implicit conversion; cast it.',
    );
  });

  it('leaves the inferred form f32, as §13 types an undeclared literal', () => {
    expect(wgslOf(src('  const xs = array(1, 2, 3);\n  return xs[n];', 'f32', 'n: u32'))).toContain(
      'array<f32, 3>(1.0, 2.0, 3.0)',
    );
    expect(
      wgslOf(src('  const xs = array(i32(1), i32(2));\n  return xs[n];', 'i32', 'n: u32')),
    ).toContain('array<i32, 2>(1, 2)');
  });
});

describe('a list initializes a local array', () => {
  const LIST = src('  const xs: array<f32, 3> = [1., 2., 3.];\n  return xs[n];', 'f32', 'n: u32');
  const CALL = src(
    '  const xs: array<f32, 3> = array<f32, 3>(1., 2., 3.);\n  return xs[n];',
    'f32',
    'n: u32',
  );

  it('builds exactly what the array<T, N>(...) call builds', () => {
    expect(stripSpans(bodyOf(LIST))).toEqual(stripSpans(bodyOf(CALL)));
    expect(wgslOf(LIST)).toBe(wgslOf(CALL));
    expect(wgslOf(LIST)).toContain('array<f32, 3>(1.0, 2.0, 3.0)');
  });

  it('is one construct node of the declared array type', () => {
    const stmt = bodyOf(LIST)[0]!;
    if (stmt.s !== 'let') throw new Error(`expected a let, got ${stmt.s}`);
    expect(stmt.expr.op).toBe('construct');
    expect(stmt.expr.type).toEqual({
      kind: 'array',
      elem: { kind: 'scalar', scalar: 'f32' },
      size: 3,
    });
    expect(stmt.expr.op === 'construct' && stmt.expr.args.length).toBe(3);
  });

  it('emits in GLSL ES 3.00 as well', () => {
    const c = compile(`"use typeshade";
interface Out {
  color: location<0, vec4>;
}
@fragment export function fs(): Out {
  const xs: array<f32, 3> = [1., 2., 3.];
  return { color: vec4(xs[0], xs[1], xs[u32(xs[0])], 1.) };
}`);
    expect(c.diagnostics).toEqual([]);
    expect(c.glsl?.fragment).toContain('float[3](1.0, 2.0, 3.0)');
  });

  it('evaluates on the CPU oracle', () => {
    const c = compile(
      src('  const xs: array<f32, 3> = [1., 2., 4.];\n  return xs[0] + xs[1] + xs[2];'),
    );
    expect(c.diagnostics).toEqual([]);
    expect(c.eval('f')).toBe(7);
  });

  it('takes an integer element type', () => {
    expect(
      wgslOf(src('  const xs: array<i32, 3> = [1, 2, 3];\n  return xs[n];', 'i32', 'n: u32')),
    ).toContain('array<i32, 3>(1, 2, 3)');
    expect(
      wgslOf(src('  const xs: array<u32, 2> = [1, 2];\n  return xs[n];', 'u32', 'n: u32')),
    ).toContain('array<u32, 2>(1u, 2u)');
    expect(
      wgslOf(src('  const xs: array<i32, 2> = [-1, 2];\n  return xs[n];', 'i32', 'n: u32')),
    ).toContain('array<i32, 2>(-1, 2)');
  });

  it('takes a bool, a vector and an arbitrary expression as elements', () => {
    expect(
      wgslOf(src('  const xs: array<bool, 2> = [true, false];\n  return xs[n];', 'bool', 'n: u32')),
    ).toContain('array<bool, 2>(true, false)');
    expect(
      wgslOf(
        src(
          '  const xs: array<vec2, 2> = [vec2(0., 0.), vec2(1., 1.)];\n  return xs[n];',
          'vec2',
          'n: u32',
        ),
      ),
    ).toContain('array<vec2<f32>, 2>(vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0))');
    expect(
      wgslOf(
        src(
          '  const xs: array<f32, 2> = [a * 2., a + 1.];\n  return xs[n];',
          'f32',
          'a: f32, n: u32',
        ),
      ),
    ).toContain('array<f32, 2>((a * 2.0), (a + 1.0))');
  });

  it('takes a `let` as readily as a `const`, and the binding stays writable', () => {
    const wgsl = wgslOf(
      src('  let xs: array<f32, 2> = [1., 2.];\n  xs[0] = 5.;\n  return xs[n];', 'f32', 'n: u32'),
    );
    expect(wgsl).toContain('var xs: array<f32, 2> = array<f32, 2>(1.0, 2.0);');
    expect(wgsl).toContain('xs[0] = 5.0;');
  });
});

describe('what a list is refused for', () => {
  it('gives a list of integer-written numbers that no use decides the f32 element type', () => {
    const constant = bothTake(src('  const xs = [1, 2, 3];\n  return xs[0];'));
    expect(constant.hover('xs =')).toContain('const xs: array<f32, 3>');
    expect(constant.result.eval('f', [])).toBe(1);
    const mutable = bothTake(src('  let xs = [1, 2];\n  xs[0] = 5.;\n  return xs[0] + xs[1];'));
    expect(mutable.hover('xs =')).toContain('let xs: array<f32, 2>');
    expect(mutable.result.eval('f', [])).toBe(7);
  });

  it('needs that annotation to be an array', () => {
    expect(diagnose(src('  const xs: f32 = [1., 2.];\n  return xs;'))).toBe(
      'An array literal needs a declared array type, got f32.',
    );
  });

  it('needs a fixed size to fill', () => {
    expect(diagnose(src('  const xs: array<f32> = [1., 2.];\n  return xs[0];'))).toBe(
      'A list needs a fixed size to fill: write the size, e.g. array<f32, 2>.',
    );
  });

  it('must have exactly that many elements', () => {
    expect(diagnose(src('  const xs: array<f32, 3> = [1., 2.];\n  return xs[0];'))).toBe(
      'array<f32, 3> takes 3 element(s), got 2.',
    );
    expect(diagnose(src('  const xs: array<f32, 2> = [1., 2., 3.];\n  return xs[0];'))).toBe(
      'array<f32, 2> takes 2 element(s), got 3.',
    );
  });

  it('rejects an element of another type, cast included', () => {
    expect(diagnose(src('  const xs: array<f32, 2> = [1., i32(2)];\n  return xs[0];'))).toBe(
      'array<f32, 2> element 1 must be f32, got i32. There is no implicit conversion; cast it.',
    );
  });

  it('rejects a spread, before counting the elements it cannot see', () => {
    const text = src(
      '  const xs: array<f32, 2> = [...a];\n  return xs[0];',
      'f32',
      'a: array<f32, 2>',
    );
    const r = compileTsSource(text);
    expect(bothHalves(text).editor).toEqual(
      r.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`),
    );
    expect(r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      'TS8013 "...a" spreads a list into a list, which a shader array does not do: write its ' +
        'elements, a[0], a[1], or a.slice() for a copy of the whole array.',
    ]);
  });

  it('names the two spellings that do work when a list is written where no type is declared', () => {
    expect(diagnose(src('  return min([1., 2.]);'))).toBe(
      'A list takes its type from the position it is written in: declare one, as "const xs: array<T, 2> = [...]" or a return type, or call array<T, 2>(...) here.',
    );
  });

  it('takes the element type by the rule a scalar declaration uses, and reports what it refuses', () => {
    expect(diagnose(src('  const xs: array<i32, 2> = [1.5, 2];\n  return xs[0];', 'i32'))).toBe(
      'array<i32, 2> element 0 must be i32, got f32. There is no implicit conversion; cast it.',
    );
    expect(diagnose(src('  const xs: array<u32, 2> = [-1, 2];\n  return xs[0];', 'u32'))).toBe(
      'array<u32, 2> element 0 must be u32, got f32. There is no implicit conversion; cast it.',
    );
    expect(
      diagnose(src('  const xs: array<i32, 2> = [3000000000, 2];\n  return xs[0];', 'i32')),
    ).toBe(
      'array<i32, 2> element 0 must be i32, got f32. There is no implicit conversion; cast it.',
    );
    expect(
      wgslOf(src('  const xs: array<i32, 2> = [1., 2.];\n  return xs[n];', 'i32', 'n: u32')),
    ).toContain('array<i32, 2>(1, 2)');
  });

  it('refuses an array of arrays, which the compiler does not flatten yet', () => {
    expect(
      diagnose(
        src('  const xs: array<array<f32, 2>, 2> = [[1., 2.], [3., 4.]];\n  return xs[0][0];'),
      ),
    ).toBe(
      'array<array<f32, 2>, 2> is an array of arrays, which the compiler does not flatten yet. ' +
        'Flatten it: one array<f32, N> indexed by row * width + column.',
    );
    expect(diagnose(src('  const xs: array<f32, 2> = [[1.], 2.];\n  return xs[0];'))).toBe(
      'array<f32, 2> element 0 must be f32, and a list is not one.',
    );
  });

  it('takes a list at module scope too, against the same annotation', () => {
    const r = compileTsSource(`"use typeshade";
      const STOPS: array<f32, 3> = [0., 0.5, 1.];
      export function f(): f32 {
        return STOPS[1];
      }
    `);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('array<f32, 3>(0.0, 0.5, 1.0)');
    const bare = bothTake(`"use typeshade";
      const STOPS = [0, 5, 1];
      export function f(): f32 {
        return STOPS[1];
      }
    `);
    expect(bare.result.wgsl).toContain(
      'const STOPS: array<f32, 3> = array<f32, 3>(0.0, 5.0, 1.0);',
    );
  });
});

describe('the missing-return-type warning', () => {
  it('is not raised for a helper, whose body says what it returns', () => {
    const r = compileTsSource(
      '"use typeshade";\n\nexport function helper(a: f32) {\n  let x: f32 = a;\n}',
    );
    expect(r.diagnostics).toEqual([]);
  });

  it('is not raised for an entry function, which wants no return type', () => {
    const r = compileTsSource(`"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function sum(gid: builtin<"global_invocation_id">) {
  out[gid.x] = 1.;
}`);
    expect(r.diagnostics).toEqual([]);
  });
});
