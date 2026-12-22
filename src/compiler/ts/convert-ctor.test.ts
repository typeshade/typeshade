import { describe, expect, it } from 'bun:test';
import { compileTsSource } from './source-file.js';
import { compile } from './compile.js';
import { typeKey } from '../../core/ir/types.js';
import type { Expr } from '../../core/ir/nodes.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { bothTake, withEditor } from '../../testing/both-halves.js';

const returning = (body: string, params: string, ret: string): string => `
    "use typeshade";
    export function f(${params}): ${ret} {
      return ${body};
    }
  `;

function lowerReturn(body: string, params: string, ret: string): Expr {
  const r = compileTsSource(returning(body, params, ret));
  expect(r.diagnostics).toEqual([]);
  const stmt = r.funcs[0]!.body[0]!;
  if (stmt.s !== 'return' || !stmt.expr) throw new Error(`expected a return, got ${stmt.s}`);
  return stmt.expr;
}

function diagnose(body: string, params: string, ret: string): string {
  const r = withEditor(compileTsSource)(returning(body, params, ret));
  expect(r.diagnostics.length).toBeGreaterThan(0);
  return r.diagnostics[0]!.message;
}

describe('a vector converts to another element kind', () => {
  it.each([
    ['vec3f(v)', 'v: vec3u', 'vec3', 'vec3<f32>'],
    ['vec3(v)', 'v: vec3u', 'vec3', 'vec3<f32>'],
    ['vec3u(v)', 'v: vec3', 'vec3u', 'vec3<u32>'],
    ['vec3i(v)', 'v: vec3', 'vec3i', 'vec3<i32>'],
    ['vec2i(v)', 'v: vec2', 'vec2i', 'vec2<i32>'],
    ['vec4u(v)', 'v: vec4i', 'vec4u', 'vec4<u32>'],
  ])('lowers %s to a one-argument construct', (body, params, ret, type) => {
    const e = lowerReturn(body, params, ret);
    expect(e.op).toBe('construct');
    if (e.op !== 'construct') return;
    expect(typeKey(e.type)).toBe(type);
    expect(e.args).toHaveLength(1);
    expect(e.args[0]!.op).toBe('param');
  });

  it('converts a swizzle: vec2(gid.xy)', () => {
    const r = compileTsSource(`
      "use typeshade";
      @compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">) {
        let uv = vec2(gid.xy);
        uv = uv;
      }
    `);
    expect(r.diagnostics).toEqual([]);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'var') throw new Error(`expected a var, got ${stmt.s}`);
    expect(typeKey(stmt.type)).toBe('vec2<f32>');
    expect(stmt.init?.op).toBe('construct');
    if (stmt.init?.op !== 'construct') return;
    expect(stmt.init.args).toHaveLength(1);
    expect(typeKey(stmt.init.args[0]!.type)).toBe('vec2<u32>');
  });

  it('leaves a same-kind single vector argument exactly as it was', () => {
    const e = lowerReturn('vec3(v)', 'v: vec3', 'vec3');
    expect(e.op).toBe('construct');
    if (e.op !== 'construct') return;
    expect(e.args).toHaveLength(1);
  });

  it('emits the constructor each target spells', () => {
    const c = compile(`
      "use typeshade";
      export function up(v: vec3u): vec3 {
        return vec3f(v);
      }
      export function down(v: vec3): vec3u {
        return vec3u(v);
      }
      export function toI(v: vec3): vec3i {
        return vec3i(v);
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('return vec3<f32>(v);');
    expect(c.wgsl).toContain('return vec3<u32>(v);');
    expect(c.wgsl).toContain('return vec3<i32>(v);');
    expect(c.glsl?.fragment).toContain('return vec3(v);');
    expect(c.glsl?.fragment).toContain('return _f2u(v);');
    expect(c.glsl?.fragment).toContain('return _f2i(v);');
  });
});

describe('the CPU oracle converts the way WGSL does', () => {
  const MOD = `
    "use typeshade";
    export function up(v: vec3u): vec3 {
      return vec3f(v);
    }
    export function down(v: vec3): vec3u {
      return vec3u(v);
    }
    export function toI(v: vec3): vec3i {
      return vec3i(v);
    }
    export function reint(v: vec3i): vec3u {
      return vec3u(v);
    }
  `;

  it('widens an integer vector to floats unchanged', () => {
    const c = compile(MOD);
    expect(c.eval('up', [[1, 2, 3]])).toEqual([1, 2, 3]);
  });

  it('saturates a float source into u32 and truncates into i32, as WGSL does', () => {
    const c = compile(MOD);
    expect(c.eval('down', [[1.7, 2.9, -3.2]])).toEqual([1, 2, 0]);
    expect(c.eval('toI', [[1.7, 2.9, -3.2]])).toEqual([1, 2, -3]);
  });

  it('reinterprets between i32 and u32 two’s-complement', () => {
    const c = compile(MOD);
    expect(c.eval('reint', [[-1, 2, 3]])).toEqual([4294967295, 2, 3]);
  });

  it('leaves an ordinary composing constructor alone', () => {
    const c = compile(`
      "use typeshade";
      export function plain(a: f32, b: f32, c: f32): vec3 {
        return vec3(a, b, c);
      }
      export function splat(a: f32): vec3 {
        return vec3(a);
      }
    `);
    expect(c.eval('plain', [1.5, 2.5, 3.5])).toEqual([1.5, 2.5, 3.5]);
    expect(c.eval('splat', [0.5])).toEqual([0.5, 0.5, 0.5]);
  });
});

describe('what stays rejected', () => {
  it('rejects a vector of another size', () => {
    expect(diagnose('vec2(v)', 'v: vec3', 'vec2')).toBe(
      'Vector constructor component count mismatch.',
    );
    expect(diagnose('vec4(v)', 'v: vec3', 'vec4')).toBe(
      'Vector constructor component count mismatch.',
    );
  });

  it('rejects composing out of parts of mixed kinds, as WGSL does', () => {
    expect(diagnose('vec3(a, 1.)', 'a: vec2u', 'vec3')).toBe(
      'Vector constructor element type mismatch: expected f32.',
    );
  });

  it('rejects a scalar of another kind, which is a cast and not a conversion', () => {
    expect(diagnose('vec3f(n)', 'n: u32', 'vec3')).toBe(
      'Vector constructor component count mismatch.',
    );
  });

  it('converts into an emulated-double vector', () => {
    bothTake('"use typeshade";\nexport function f(v: vec3): vec3f64 { return vec3f64(v); }\n');
  });
});

describe('a conversion to a vector of bools on the CPU', () => {
  it('gives true for every lane that is not zero', () => {
    const { result } = bothTake(
      '"use typeshade";\nexport function f(v: vec3): vec3b { return vec3b(v); }\n',
    );
    expect(result.eval('f', [[0, 0.5, -1]])).toEqual([false, true, true]);
  });
});

describe('vecN<T>(...) names the element, and vecN() is the zero', () => {
  it('vec3<u32>(1, 2, 3) builds an unsigned vector and vec3() the zero', () => {
    expect(typeKey(lowerReturn('vec3<u32>(1, 2, 3)', '', 'vec3u').type)).toBe('vec3<u32>');
    expect(typeKey(lowerReturn('vec2<i32>(1, 2)', '', 'vec2i').type)).toBe('vec2<i32>');
    expect(typeKey(lowerReturn('vec4<f32>(1., 2., 3., 4.)', '', 'vec4').type)).toBe('vec4<f32>');
    expect(typeKey(lowerReturn('vec3<bool>(true, false, true)', '', 'vec3b').type)).toBe(
      'vec3<bool>',
    );
    expect(typeKey(lowerReturn('vec3()', '', 'vec3').type)).toBe('vec3<f32>');
    expect(typeKey(lowerReturn('vec4u()', '', 'vec4u').type)).toBe('vec4<u32>');
  });

  it('emits the element the type argument named, on both targets', () => {
    const r = compile(`"use typeshade";
function pick(u: vec3<u32>, z: vec3f): f32 { let s = 0.; for (let i: u32 = 0; i < 2; i++) { s += f32(u[i]) + z[i]; } return s; }
@fragment export function fs(): vec4 {
  const u = vec3<u32>(1, 2, 3);
  const z = vec3();
  return vec4(pick(u, z), 0., 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('vec3<u32>(1u, 2u, 3u)');
    expect(r.wgsl).toContain('vec3<f32>(0.0, 0.0, 0.0)');
    expect(r.glsl?.fragment).toContain('uvec3(1u, 2u, 3u)');
    expect(r.glsl?.fragment).toContain('vec3(0.0, 0.0, 0.0)');
  });

  it('array<T, N>() is the zero value: each element its type zero, on every target', () => {
    const r = compile(`"use typeshade";
class P {
  k: u32;
  v: vec2;
}
@fragment export function fs(): vec4 {
  let stack: array<u32, 32> = array<u32, 32>();
  stack[3] = stack[3] + 1;
  const vs = array<vec3, 4>();
  const ms = array<mat2x2, 2>();
  const ps = array<P, 2>();
  return vec4(f32(stack[3] + stack[31]) + vs[3].z + vs[u32(stack[3])].x, ms[1][1].y + ms[u32(stack[3])][0].x, f32(ps[1].k) + ps[0].v.x + ps[u32(stack[3])].v.y, f32(stack[u32(vs[3].z)]));
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain(
      `array<u32, 32>(${Array.from({ length: 32 }, () => '0u').join(', ')})`,
    );
    expect(r.wgsl).toMatch(/array<vec3<f32>, 4>\(/);
    expect(r.wgsl).toMatch(/array<mat2x2<f32>, 2>\(/);
    expect(r.wgsl).toMatch(/array<P, 2>\(/);
    expect(r.glsl?.fragment).toContain(
      `uint[32](${Array.from({ length: 32 }, () => '0u').join(', ')})`,
    );
    for (const make of [compileModule, compileModuleJs]) {
      const out = make(r.module).fns['fs']!() as number[];
      expect(out).toEqual([1, 0, 0, 0]);
    }
  });

  it('keeps a wrong count TS8019, and refuses an array with no size or no zero literal', () => {
    const err = (body: string): string[] =>
      withEditor(compile)(
        `"use typeshade";
export function f(n: u32): u32 {
${body}
}
`,
      )
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${d.code} ${d.message}`);
    expect(err('  const a = array<u32, 32>(1, 2);\n  return n;')).toEqual([
      'TS8019 array constructor expects 32 element(s), got 2.',
    ]);
    expect(err('  const a = array<u32>();\n  return n;')).toEqual([
      'TS8099 array<u32>() has no zero value: an array with no size lives only in a storage binding, which the host fills. Give it a size: array<u32, 4>().',
    ]);
    expect(err('  const a = array<f64, 2>();\n  return n;')).toEqual([
      'TS8019 array<f64, 2>() has no zero-value form here: its element f64 has no zero literal on this path. Write the 2 elements out.',
    ]);
  });

  it('refuses a second element name, and one that is not an element at all', () => {
    expect(diagnose('vec3u<f32>(1, 2, 3)', '', 'vec3u')).toBe(
      'vec3u<f32> names two element types; vec3u is already u32. Write vec3<f32> or vec3u.',
    );
    expect(diagnose('vec3<mat4>(1, 2, 3)', '', 'vec3')).toBe(
      'vec3<mat4> is not a vector element type; write vec3<f32>, <i32>, <u32> or <bool>, or the short form vec3f.',
    );
    expect(typeKey(lowerReturn('vec3u<u32>(1, 2, 3)', '', 'vec3u').type)).toBe('vec3<u32>');
  });

  it('vec3f64() and vec4<f64>() are the zero of the emulated double', () => {
    for (const [body, ret, zero] of [
      ['vec3f64()', 'vec3f64', [0, 0, 0]],
      ['vec4<f64>()', 'vec4f64', [0, 0, 0, 0]],
    ] as const) {
      const { result } = bothTake(
        `"use typeshade";\nexport function f(): ${ret} { return ${body}; }\n`,
      );
      expect(result.eval('f', [])).toEqual(zero);
    }
  });
});

describe('a scalar conversion takes a scalar, and a literal it can hold', () => {
  it('refuses u32(-1) naming the range, where it used to emit u32(-1.0)', () => {
    expect(diagnose('u32(-1)', '', 'u32')).toBe(
      'u32(-1) is out of range: a u32 holds 0 to 4294967295, and the two targets compute ' +
        'different values for a float that does not. Measured: u32(-1.) is 0 on WGSL and ' +
        '4294967295 on GLSL ES 3.00, and u32(4.3e9) is 4294967295 there and 5032960 here. ' +
        'Clamp it first if you want one answer, e.g. u32(clamp(x, 0., 4294967295.)).',
    );
    expect(diagnose('i32(4294967295)', '', 'i32')).toBe(
      'i32(4294967295) is out of range: an i32 holds -2147483648 to 2147483647, and the two ' +
        'targets compute different values for a float that does not. Measured: u32(-1.) is 0 ' +
        'on WGSL and 4294967295 on GLSL ES 3.00, and u32(4.3e9) is 4294967295 there and ' +
        '5032960 here. Clamp it first if you want one answer, e.g. ' +
        'i32(clamp(x, -2147483648., 2147483647.)).',
    );
    expect(typeKey(lowerReturn('i32(-1)', '', 'i32').type)).toBe('i32');
    expect(typeKey(lowerReturn('u32(4294967295)', '', 'u32').type)).toBe('u32');
  });

  it("folds an INT to INT conversion rather than refusing it, with the target's wrap", () => {
    const r = compile(`"use typeshade";
@fragment export function fs(): vec4 {
  const k: i32 = -1;
  const m: u32 = u32(4294967295);
  return vec4(f32(u32(k)) * 0., f32(i32(m)) * 0., 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('4294967295u');
    expect(r.wgsl).not.toContain('u32(-1)');
    expect(r.glsl?.fragment).toContain('4294967295u');
    expect(r.glsl?.fragment).not.toContain('uint(-1)');
  });

  it('wraps the fold the way the hardware does, so the check cannot contradict the emit', () => {
    const r = compile(`"use typeshade";
@fragment export function fs(): vec4 {
  const a: i32 = 100000;
  const b: i32 = 100000;
  const p: i32 = 1;
  const q: i32 = 2;
  return vec4(f32(u32(a * b)) * 0., f32(u32(p / q - 1)) * 0., 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('1410065408u');
    expect(r.wgsl).toContain('4294967295u');
  });

  it('refuses a FLOAT conversion out of range, through a const reference too', () => {
    const one = (body: string): readonly string[] =>
      compile(`"use typeshade"
@fragment export function fs(): vec4 {
${body}
  return vec4(f32(u32(k)) * 0., 0., 0., 1.)
}
`)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => d.message);
    const range =
      'is out of range: a u32 holds 0 to 4294967295, and the two targets compute different ' +
      'values for a float that does not.';
    expect(one('  const k = -1.')[0]).toContain(range);
    expect(one('  const j = -1.\n  const k = j')[0]).toContain(range);
    expect(one('  const k = Math.floor(-1.5)')[0]).toContain(range);
    expect(one('  const k = -0.5')).toEqual([]);
  });

  it('leaves a RUNTIME conversion alone, where the two targets agree', () => {
    const r = compile(`"use typeshade";
@fragment export function fs(): vec4 {
  let k: i32 = -1;
  return vec4(f32(u32(k)) * 0., 0., 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('u32(k)');
    expect(r.glsl?.fragment).toContain('uint(k)');
  });

  it('refuses f32(vec3) naming the scalar rule', () => {
    expect(diagnose('f32(v)', 'v: vec3', 'f32')).toBe(
      'f32() takes a scalar; got vec3. A vector is converted component-wise by its own ' +
        'constructor, e.g. vec3(v).',
    );
    expect(diagnose('u32(v)', 'v: vec2i', 'u32')).toBe(
      'u32() takes a scalar; got vec2i. A vector is converted component-wise by its own ' +
        'constructor, e.g. vec2u(v).',
    );
    expect(typeKey(lowerReturn('f32(f64(x))', 'x: f32', 'f32').type)).toBe('f32');
  });
});

describe('array(...) infers its element type and its count', () => {
  it('array(1., 2., 3.) infers array<f32, 3>', () => {
    expect(typeKey(lowerReturn('array(1., 2., 3.)[0]', '', 'f32').type)).toBe('f32');
    const r = compile(`"use typeshade";
@fragment export function fs(): vec4 {
  const a = array(1., 2., 3.);
  return vec4(a[0], a[1], a[u32(a[2])], 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('array<f32, 3>(1.0, 2.0, 3.0)');
    expect(r.glsl?.fragment).toContain('float[3](1.0, 2.0, 3.0)');
  });

  it('infers a vector element too, and keeps the explicit form working', () => {
    const r = compile(`"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = array(uv, uv);
  const b = array<f32, 2>(1., 2.);
  return vec4(a[u32(uv.x)], b[0], b[u32(uv.y)]);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('array<vec2<f32>, 2>(uv, uv)');
    expect(r.wgsl).toContain('array<f32, 2>(1.0, 2.0)');
  });

  it('refuses elements that disagree, and an empty list with nothing to infer from', () => {
    expect(diagnose('array(1., i32(2))[0]', '', 'f32')).toBe(
      'array(...) infers one element type from its elements; element 0 is f32 and element 1 ' +
        'is i32. Cast the odd one, or write the type out: array<f32, 2>(...).',
    );
    expect(diagnose('array()[0]', '', 'f32')).toBe(
      'array() has no elements to infer from: the element type and the count come from them. ' +
        'Give it elements, or write both out with the values: array<f32, 4>(0., 0., 0., 0.).',
    );
  });
});
