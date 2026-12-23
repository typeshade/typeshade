// Verifies: Rule 7.7, Rule 9.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compile, compileTsSource } from '../../testing/builtins-halves.js';
import { typeKey } from '../../core/ir/types.js';
import type { Expr } from '../../core/ir/nodes.js';

function lowerReturn(body: string, params = 'x: f32, y: f32'): Expr {
  const r = compileTsSource(`
    "use typeshade";
    export function f(${params}): f32 {
      return ${body};
    }
  `);
  expect(r.diagnostics).toEqual([]);
  const stmt = r.funcs[0]!.body[0]!;
  if (stmt.s !== 'return' || !stmt.expr) throw new Error(`expected a return, got ${stmt.s}`);
  return stmt.expr;
}

function diagnose(source: string): string {
  const r = compileTsSource(`"use typeshade";\n${source}`);
  expect(r.diagnostics.length).toBeGreaterThan(0);
  return r.diagnostics[0]!.message;
}

function expectCall(e: Expr, fn: string, type: string): void {
  expect(e.op).toBe('call');
  if (e.op !== 'call') return;
  expect(e.fn).toBe(fn);
  expect(typeKey(e.type)).toBe(type);
}

function withoutSpans<T>(node: T): T {
  if (Array.isArray(node)) return node.map(withoutSpans) as T;
  if (node === null || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === 'span') continue;
    out[k] = withoutSpans(v);
  }
  return out as T;
}

describe('the builtins the surface had no name for', () => {
  it.each([
    ['exp2(x)', 'exp2'],
    ['saturate(x)', 'saturate'],
    ['fwidth(x)', 'fwidth'],
    ['dpdx(x)', 'dpdx'],
    ['dpdy(x)', 'dpdy'],
  ])('lowers %s to a call of the same id', (source, fn) => {
    expectCall(lowerReturn(source), fn, 'f32');
  });

  it('lowers fma(a, b, c) to a three-argument call', () => {
    const e = lowerReturn('fma(x, y, x)');
    expectCall(e, 'fma', 'f32');
    if (e.op === 'call') expect(e.args).toHaveLength(3);
  });

  it('keeps a vector result type', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function f(v: vec3): vec3 {
        return saturate(v);
      }
    `);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'return' || !stmt.expr) throw new Error('expected a return');
    expect(typeKey(stmt.expr.type)).toBe('vec3<f32>');
  });

  it('spells them for each target', () => {
    const c = compile(`
      "use typeshade";
      export function f(x: f32, y: f32): f32 {
        return exp2(x) + saturate(y) + fwidth(x) + dpdx(x) + dpdy(y) + fma(x, y, x);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('exp2(x)');
    expect(c.wgsl).toContain('saturate(y)');
    expect(c.wgsl).toContain('dpdx(x)');
    expect(c.wgsl).toContain('fma(x, y, x)');
    expect(c.glsl?.fragment).toContain('clamp(y, 0.0, 1.0)');
    expect(c.glsl?.fragment).toContain('dFdx(x)');
    expect(c.glsl?.fragment).toContain('((x) * (y) + (x))');
  });

  it('evaluates on the CPU oracle', () => {
    const c = compile(`
      "use typeshade";
      export function f(x: f32, y: f32): f32 {
        return exp2(x) + saturate(y) + fma(x, y, x);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [3, 2])).toBe(18);
  });
});

describe('atan with two arguments', () => {
  it('lowers atan(y, x) to the atan2 id and atan(x) to atan', () => {
    expectCall(lowerReturn('atan(y, x)'), 'atan2', 'f32');
    expectCall(lowerReturn('atan(x)'), 'atan', 'f32');
  });

  it('spells atan2 in WGSL and atan in GLSL', () => {
    const c = compile(`
      "use typeshade";
      export function f(x: f32, y: f32): f32 {
        return atan(y, x);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('atan2(y, x)');
    expect(c.glsl?.fragment).toContain('atan(y, x)');
    expect(c.eval('f', [1, 1])).toBeCloseTo(Math.atan2(1, 1), 12);
  });

  it('still rejects three arguments', () => {
    expect(
      diagnose(`
        export function f(x: f32): f32 {
          return atan(x, x, x);
        }
      `),
    ).toBe('atan expects 1 argument, or 2 for atan(y, x), got 3.');
  });
});

describe('select', () => {
  it('lowers select(f, t, c) to the select Expr, WGSL argument order', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function f(a: f32, b: f32, c: bool): f32 {
        return select(a, b, c);
      }
    `);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'return' || !stmt.expr) throw new Error('expected a return');
    const e = stmt.expr;
    expect(e.op).toBe('select');
    if (e.op !== 'select') return;
    expect(e.ifFalse.op === 'param' && e.ifFalse.name).toBe('a');
    expect(e.ifTrue.op === 'param' && e.ifTrue.name).toBe('b');
    expect(e.cond.op === 'param' && e.cond.name).toBe('c');
  });

  it('is the same IR the ternary already built', () => {
    const viaCall = compileTsSource(`
      "use typeshade";
      export function f(a: f32, b: f32, c: bool): f32 {
        return select(a, b, c);
      }
    `);
    const viaTernary = compileTsSource(`
      "use typeshade";
      export function f(a: f32, b: f32, c: bool): f32 {
        return c ? b : a;
      }
    `);
    expect(viaCall.diagnostics).toEqual([]);
    expect(viaTernary.diagnostics).toEqual([]);
    expect(withoutSpans(viaCall.funcs[0]!.body)).toEqual(withoutSpans(viaTernary.funcs[0]!.body));
  });

  it('emits select in WGSL and mix in GLSL, and evaluates both arms', () => {
    const c = compile(`
      "use typeshade";
      export function f(a: f32, b: f32, c: bool): f32 {
        return select(a, b, c);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('select(a, b, c)');
    expect(c.glsl?.fragment).toContain('mix(a, b, c)');
    expect(c.eval('f', [1, 2, true])).toBe(2);
    expect(c.eval('f', [1, 2, false])).toBe(1);
  });

  it('takes the arms’ kind for a bare integer literal', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function f(n: u32, c: bool): u32 {
        return select(0, n, c);
      }
    `);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'return' || stmt.expr?.op !== 'select') throw new Error('expected a select');
    expect(typeKey(stmt.expr.ifFalse.type)).toBe('u32');
    expect(typeKey(stmt.expr.type)).toBe('u32');
  });

  it('lets a user-declared select win, as a name in the file', () => {
    const c = compile(`
      "use typeshade";
      export function select(a: f32, b: f32, c: f32): f32 {
        return a + b + c;
      }
      export function f(x: f32): f32 {
        return select(x, x, x);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [2])).toBe(6);
  });

  it('names the argument order when the condition is not last', () => {
    expect(
      diagnose(`
        export function f(c: bool, a: f32, b: f32): f32 {
          return select(c, a, b);
        }
      `),
    ).toBe(
      "select condition must be bool or a vector of bools, got f32. The order is WGSL's: " +
        'select(falseValue, trueValue, cond).',
    );
  });

  it('rejects the wrong argument count', () => {
    expect(
      diagnose(`
        export function f(a: f32, c: bool): f32 {
          return select(a, c);
        }
      `),
    ).toBe(
      "select expects 3 argument(s), got 2. The order is WGSL's: select(falseValue, trueValue, cond).",
    );
  });

  it('rejects arms of different types', () => {
    expect(
      diagnose(`
        export function f(a: f32, b: u32, c: bool): f32 {
          return select(a, b, c);
        }
      `),
    ).toBe('select arm type mismatch: f32 vs u32.');
  });
});

describe('the bool and f64 casts', () => {
  it('lowers bool(i) to the compare WGSL’s conversion means', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function f(i: i32): f32 {
        return bool(i) ? 1. : 0.;
      }
    `);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'return' || stmt.expr?.op !== 'select') throw new Error('expected a select');
    const cond = stmt.expr.cond;
    expect(cond.op).toBe('compare');
    if (cond.op !== 'compare') return;
    expect(cond.cop).toBe('!=');
    expect(typeKey(cond.b.type)).toBe('i32');
  });

  it('folds bool() of a literal, and is the identity on a bool', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function f(c: bool): bool {
        return bool(c);
      }
      export function g(): bool {
        return bool(0);
      }
    `);
    expect(r.diagnostics).toEqual([]);
    expect(withoutSpans(r.funcs[0]!.body[0])).toEqual({
      s: 'return',
      expr: { op: 'param', type: expect.anything(), name: 'c' },
    });
    expect(withoutSpans(r.funcs[1]!.body[0])).toEqual({
      s: 'return',
      expr: { op: 'lit', type: expect.anything(), value: false },
    });
  });

  it('evaluates bool(i) both ways', () => {
    const c = compile(`
      "use typeshade";
      export function f(i: i32): f32 {
        return bool(i) ? 1. : 2.;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('(i != 0)');
    expect(c.eval('f', [0])).toBe(2);
    expect(c.eval('f', [5])).toBe(1);
  });

  it('widens an f32 to f64 with the same call toF64 makes', () => {
    const e = lowerReturn('f32(f64(x))');
    expect(e.op).toBe('call');
    if (e.op !== 'call') return;
    expectCall(e.args[0]!, 'f64', 'f64');
  });

  it('keeps the whole double in f64(0.1)', () => {
    const c = compile(`
      "use typeshade";
      export function g(x: f32): f64 {
        return f64(x) + f64(0.1);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('vec2<f32>(0.10000000149011612, -1.4901161415892261e-9)');
    expect(c.eval('g', [3])).toBeCloseTo(3.1, 15);
  });

  it('is the identity on a value that is already f64', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function g(x: f32): f64 {
        return f64(f64(x));
      }
    `);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'return' || stmt.expr?.op !== 'call') throw new Error('expected a call');
    expect(stmt.expr.fn).toBe('f64');
    expect(stmt.expr.args[0]!.op).toBe('param');
  });

  it('rejects bool() of a vector and f64() of an integer', () => {
    expect(
      diagnose(`
        export function f(v: vec3): f32 {
          return bool(v) ? 1. : 0.;
        }
      `),
    ).toBe('bool() takes a numeric scalar, got vec3.');
    expect(
      diagnose(`
        export function f(i: i32): f64 {
          return f64(i);
        }
      `),
    ).toBe('f64() widens an f32, got i32. Cast to f32 first, e.g. f64(f32(x)).');
  });
});

describe('the ** operator', () => {
  it('lowers a ** b to pow(a, b)', () => {
    const e = lowerReturn('x ** y');
    expectCall(e, 'pow', 'f32');
    if (e.op === 'call') {
      expect(e.args[0]!.op).toBe('param');
      expect(e.args[1]!.op).toBe('param');
    }
  });

  it('emits pow on both targets and evaluates it', () => {
    const c = compile(`
      "use typeshade";
      export function f(x: f32): f32 {
        return x ** 2. + 2. ** x;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('(pow(abs(x), 2.0) + pow(2.0, x))');
    expect(c.glsl?.fragment).toContain('(pow(abs(x), 2.0) + pow(2.0, x))');
    expect(c.eval('f', [3])).toBe(17);
  });

  it('works component-wise on two vectors', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function f(a: vec3, b: vec3): vec3 {
        return a ** b;
      }
    `);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'return' || stmt.expr?.op !== 'call') throw new Error('expected a call');
    expect(typeKey(stmt.expr.type)).toBe('vec3<f32>');
  });

  it('rejects a vector base with a scalar exponent, naming the splat', () => {
    expect(
      diagnose(`
        export function f(v: vec3): vec3 {
          return v ** 2.;
        }
      `),
    ).toBe(
      'Type mismatch: cannot ** vec3 and f32. ** is pow(a, b), which takes two values of ' +
        'one type; splat the exponent, e.g. v ** vec3(2.).',
    );
  });
});

describe('discard', () => {
  const FRAGMENT = `
    "use typeshade";
    interface Color {
      color: location<0, vec4>;
    }
    @fragment export function fs(p: builtin<"position">): Color {
      if (p.x > 0.5) {
        discard;
      }
      return { color: vec4(1., 0., 0., 1.) };
    }
  `;

  it('lowers to the discard statement', () => {
    const r = compileTsSource(FRAGMENT);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'if') throw new Error(`expected an if, got ${stmt.s}`);
    expect(withoutSpans(stmt.arms[0]!.body)).toEqual([{ s: 'discard' }]);
  });

  it('emits discard on both targets', () => {
    const c = compile(FRAGMENT);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('discard;');
    expect(c.glsl?.fragment).toContain('discard;');
  });

  it('kills the fragment on the CPU oracle', () => {
    const c = compile(FRAGMENT);
    expect(c.eval('fs', [[0.2, 0, 0, 1]])).toEqual({ color: [1, 0, 0, 1] });
    expect(c.eval('fs', [[0.9, 0, 0, 1]])).toBeUndefined();
  });

  it('is allowed in a helper, whose callers are not known here', () => {
    bothTake(`
      "use typeshade";
      export function cut(a: f32): f32 {
        if (a < 0.) {
          discard;
        }
        return a;
      }
    `);
  });

  it('is rejected in a vertex or compute entry', () => {
    expect(
      diagnose(`
        @vertex export function vs(i: builtin<"vertex_index">): vec4 {
          discard;
          return vec4(0.);
        }
      `),
    ).toBe('"discard" is only valid in a fragment shader; "vs" is a vertex entry.');
    expect(
      diagnose(`
        declare const xs: storage<array<f32>, "read_write">
        @compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">) {
          discard;
          xs[gid.x] = 1.;
        }
      `),
    ).toBe('"discard" is only valid in a fragment shader; "k" is a compute entry.');
  });

  it('escapes a local named discard without turning it into a discard statement', () => {
    const source = `
      "use typeshade";
      export function f(x: f32): f32 {
        let discard = x;
        discard = x + 1.;
        return discard;
      }
    `;
    const r = compileTsSource(source);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).not.toMatch(/\bvar discard:/);
    expect(r.funcs[0]!.body.some((s) => s.s === 'discard')).toBe(false);
    expect(compile(source).eval('f', [2])).toBe(3);
  });
});

describe('the fragment-only rule follows calls, not just the entry body', () => {
  it('reports discard in a helper the entry calls, naming the chain', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function cut(x: f32): f32 {
        if (x > 0.5) {
          discard;
        }
        return x;
      }
      interface VsOut {
        pos: builtin<"position">;
      }
      @vertex export function vs(): VsOut {
        const k = cut(1.);
        return { pos: vec4(k, 0., 0., 1.) };
      }
    `);
    expect(r.diagnostics[0]!.code).toBe('TS8099');
    expect(r.diagnostics[0]!.message).toBe(
      '"discard" is only valid in a fragment shader; "cut" is reachable from the vertex entry "vs".',
    );
  });

  it('reports a derivative two levels deep from a compute entry', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function inner(x: f32): f32 {
        return fwidth(x);
      }
      export function outer(x: f32): f32 {
        return inner(x) * 2.;
      }
      declare const out: storage<array<f32>, "read_write">;
      @compute([1, 1, 1]) export function k(gid: builtin<"global_invocation_id">) {
        out[gid.x] = outer(1.);
      }
    `);
    expect(r.diagnostics[0]!.code).toBe('TS8099');
    expect(r.diagnostics[0]!.message).toBe(
      '"fwidth" is only valid in a fragment shader; "inner" is reachable from the compute entry "k".',
    );
  });

  it('says nothing about a helper NOTHING calls — the negative that makes it a walk', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function unused(x: f32): f32 {
        if (x > 0.5) {
          discard;
        }
        return x;
      }
      interface VsOut {
        pos: builtin<"position">;
      }
      @vertex export function vs(): VsOut {
        return { pos: vec4(0., 0., 0., 1.) };
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });
});

describe('** refuses each operand kind that pow has no form for', () => {
  const cases: readonly [string, string, string][] = [
    ['an integer base', 'export function f(i: i32): i32 {\n  return i ** 2;\n}', 'i32'],
    ['an integer exponent', 'export function f(x: f32, i: i32): f32 {\n  return x ** i;\n}', 'i32'],
    ['a bool', 'export function f(b: bool): bool {\n  return b ** b;\n}', 'bool'],
  ];
  it('accepts a written number as the exponent, which is an f32 here', () => {
    const r = compileTsSource(
      '"use typeshade";\nexport function f(x: f32): f32 {\n  return x ** 2;\n}',
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('pow(abs(x), 2.0)');
  });

  it.each(cases)('rejects %s', (_label, src, mentioned) => {
    const message = diagnose(src);
    expect(message).toContain('**');
    expect(message).toContain(mentioned);
  });
});

describe('the derivative stubs keep the shape their argument has', () => {
  it('evaluates a component of a vector derivative, and a length over one', () => {
    const c = compile(`
      "use typeshade";
      interface Color {
        color: location<0, vec4>;
      }
      @fragment export function fs(p: builtin<"position">): Color {
        const d = dpdx(p.xyz);
        const w = length(fwidth(p.xy));
        return { color: vec4(d.x, w, 0., 1.) };
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('fs', [[0.5, 0.5, 0.5, 1]])).toEqual({ color: [0, 0, 0, 1] });
  });
});

describe('a function the file declares wins over a builtin of its name (Rule 9.5)', () => {
  const ARITY: Readonly<Record<string, number>> = {
    exp2: 1,
    saturate: 1,
    fwidth: 1,
    dpdx: 1,
    dpdy: 1,
    bool: 1,
    f64: 1,
    fma: 3,
    select: 3,
  };

  it.each(Object.keys(ARITY))('calls the declared %s, not the builtin', (name) => {
    const arity = ARITY[name]!;
    const params = Array.from({ length: arity }, (_, i) => `a${i}: f32`).join(', ');
    const args = Array.from({ length: arity }, () => '2.').join(', ');
    const c = compile(`
      "use typeshade";
      export function ${name}(${params}): f32 {
        return 99.;
      }
      export function g(): f32 {
        return ${name}(${args});
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain(`fn ${name}_(`);
    expect(c.wgsl).toContain(`return ${name}_(`);
    expect(c.wgsl).not.toContain(`fn ${name}(`);
    expect(c.eval('g', [])).toBe(99);
  });

  it.each(['saturate', 'fma', 'dpdx', 'dpdy'])(
    'calls the declared %s on GLSL too, where the backend has a rewrite for that name',
    (name) => {
      const arity = name === 'fma' ? 3 : 1;
      const params = Array.from({ length: arity }, (_, i) => `a${i}: f32`).join(', ');
      const args = Array.from({ length: arity }, () => '2.').join(', ');
      const c = compile(`
        "use typeshade";
        export function ${name}(${params}): f32 {
          return 99.;
        }
        interface Color {
          color: location<0, vec4>
        }
        @fragment export function fs(): Color {
          const v = ${name}(${args});
          return { color: vec4(v, v, v, 1.) };
        }
      `);
      expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(c.glsl?.fragment).toContain('99.0');
      expect(c.glsl?.fragment).not.toContain('clamp(2.0, 0.0, 1.0)');
      expect(c.eval('fs', [])).toEqual({ color: [99, 99, 99, 1] });
    },
  );

  it('wins over a name that was already a builtin: the declaration on the CPU and in both writers', () => {
    const c = compile(`
      "use typeshade";
      export function pow(a: f32, b: f32): f32 {
        return 99.;
      }
      export function g(): f32 {
        return pow(2., 2.);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('fn pow_(');
    expect(c.wgsl).toContain('return pow_(2.0, 2.0);');
    expect(c.eval('g', [])).toBe(99);
  });

  it('wins over a name the writers RESPELL, and each writer calls the declaration by its new name', () => {
    for (const [decl, call, wgsl, glsl] of [
      [
        'inverseSqrt(x: f32): f32 { return 99.; }',
        'inverseSqrt(p.x)',
        'inverseSqrt(p.x)',
        'inversesqrt(p.x)',
      ],
      [
        'atan(y: f32, x: f32): f32 { return 99.; }',
        'atan(p.x, p.y)',
        'atan2(p.x, p.y)',
        'atan(p.x, p.y)',
      ],
    ] as const) {
      const c = compile(`
        "use typeshade";
        interface Color {
          color: location<0, vec4>
        }
        export function ${decl}
        @fragment export function fs(p: builtin<"position">): Color {
          const v = ${call};
          return { color: vec4(v, v, v, 1.) };
        }
      `);
      expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(c.wgsl).not.toContain(wgsl);
      expect(c.glsl?.fragment).not.toContain(glsl);
      expect(c.glsl?.fragment).toContain('99.0');
      expect(c.eval('fs', [[0, 0, 0, 1]])).toEqual({ color: [99, 99, 99, 1] });
    }
  });
});

describe('all(bool) and any(bool) return the bool on both targets', () => {
  const both = (src: string): { wgsl: string; glsl: string } => {
    const r = compile(src);
    expect(r.diagnostics.filter((d) => d.category === 'error').map((d) => d.message)).toEqual([]);
    return { wgsl: r.wgsl ?? '', glsl: r.glsl?.fragment ?? '' };
  };
  const FS = (body: string): string => `"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;

  it('lowers to the argument itself, so neither target spells a one-component reduction', () => {
    const { wgsl, glsl } = both(
      FS(`  const c = uv.x > 0.5
  return vec4(select(0., 1., all(c)), select(0., 1., any(c)), 0., 1.)`),
    );
    expect(wgsl).toContain('select(0.0, 1.0, c)');
    expect(wgsl).not.toMatch(/\ball\(/);
    expect(wgsl).not.toMatch(/\bany\(/);
    expect(glsl).not.toMatch(/\ball\(/);
    expect(glsl).not.toMatch(/\bany\(/);
  });

  it('agrees with the vector form on the CPU, for both answers', () => {
    const r = compile(
      FS(`  const c = uv.x > 0.5
  return vec4(select(0., 1., all(c)), select(0., 1., any(c)), 0., 1.)`),
    );
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.eval('fs', [[1, 0]])).toEqual([1, 1, 0, 1]);
    expect(r.eval('fs', [[0, 0]])).toEqual([0, 0, 0, 1]);
  });

  it('still reduces a vector of bools, which is the form that needs the builtin', () => {
    const { wgsl, glsl } = both(
      FS(`  const m = uv > vec2(0.5, 0.5)
  return vec4(select(0., 1., all(m)), select(0., 1., any(m)), 0., 1.)`),
    );
    expect(wgsl).toContain('all(m)');
    expect(wgsl).toContain('any(m)');
    expect(glsl).toContain('all(m)');
    expect(glsl).toContain('any(m)');
  });
});
