import { describe, expect, it } from 'bun:test';
import { compileTsSource } from './source-file.js';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';
import { typeKey } from '../../core/ir/types.js';
import type { ConstDecl } from '../../core/ir/nodes.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';

function editorAgrees(source: string): ReturnType<typeof compileTsSource> {
  const r = compileTsSource(source);
  const editor = bothHalves(source).editor;
  for (const d of r.diagnostics.filter((e) => e.category === 'error')) {
    expect(editor).toContain(`typeshade ${d.code}: ${d.message}`);
  }
  return r;
}

function constsOf(source: string): readonly ConstDecl[] {
  const r = editorAgrees(`"use typeshade";\n${source}`);
  expect(r.diagnostics).toEqual([]);
  return r.consts;
}

function diagnose(source: string): string {
  return diagnoseFull(source).message;
}

function diagnoseFull(source: string): { code: string | undefined; message: string } {
  const r = editorAgrees(`"use typeshade";\n${source}`);
  expect(r.diagnostics.length).toBeGreaterThan(0);
  const d = r.diagnostics[0]!;
  return { code: d.code, message: d.message };
}

describe('a vector module constant', () => {
  const SRC = `
    const UP = vec3(0., 1., 0.)
    export function f(): vec3 {
      return UP;
    }
  `;

  it('is a ConstDecl carrying its value as an expression', () => {
    const [c] = constsOf(SRC);
    expect(c!.name).toBe('UP');
    expect(typeKey(c!.type)).toBe('vec3<f32>');
    expect(c!.valueExpr?.op).toBe('construct');
    if (c!.valueExpr?.op !== 'construct') return;
    expect(c!.valueExpr.args.map((a) => (a.op === 'lit' ? a.value : undefined))).toEqual([0, 1, 0]);
  });

  it('emits a module-scope const on both targets', () => {
    const c = compile(`"use typeshade";\n${SRC}`);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('const UP: vec3<f32> = vec3<f32>(0.0, 1.0, 0.0);');
    expect(c.glsl?.fragment).toContain('const vec3 UP = vec3(0.0, 1.0, 0.0);');
  });

  it('reads as a constref in a function body, and evaluates', () => {
    const r = editorAgrees(`"use typeshade";\n${SRC}`);
    const stmt = r.funcs[0]!.body[0]!;
    if (stmt.s !== 'return' || !stmt.expr) throw new Error('expected a return');
    expect(stmt.expr.op).toBe('constref');
    const c = compile(`"use typeshade";\n${SRC}`);
    expect(c.eval('f', [])).toEqual([0, 1, 0]);
  });

  it('takes a declared type, a splat and an integer element kind', () => {
    const c = compile(`
      "use typeshade";
      const SKY: vec4 = vec4(0.4, 0.6, 0.9, 1.);
      const H = vec2(0.5);
      const N = vec3u(u32(1), u32(2), u32(3));
      export function a(): vec4 {
        return SKY;
      }
      export function b(): vec2 {
        return H;
      }
      export function c(): vec3u {
        return N;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('const SKY: vec4<f32> = vec4<f32>(0.4, 0.6, 0.9, 1.0);');
    expect(c.wgsl).toContain('const H: vec2<f32> = vec2<f32>(0.5);');
    expect(c.wgsl).toContain('const N: vec3<u32> = vec3<u32>(1u, 2u, 3u);');
    expect(c.eval('a', [])).toEqual([0.4, 0.6, 0.9, 1]);
    expect(c.eval('b', [])).toEqual([0.5, 0.5]);
    expect(c.eval('c', [])).toEqual([1, 2, 3]);
  });

  it('takes arithmetic over literals, folded by the writers', () => {
    const c = compile(`
      "use typeshade";
      const V = vec3(1. / 3., -2., 0.5 * 4.);
      export function f(): vec3 {
        return V;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('const V: vec3<f32> = vec3<f32>((1.0 / 3.0), (-2.0), (0.5 * 4.0));');
    expect(c.eval('f', [])).toEqual([1 / 3, -2, 2]);
  });

  it('takes an earlier module const as a component', () => {
    const c = compile(`
      "use typeshade";
      const K: f32 = 2.;
      const V = vec3(K, K, K);
      export function f(): vec3 {
        return V;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('const V: vec3<f32> = vec3<f32>(K, K, K);');
    expect(c.eval('f', [])).toEqual([2, 2, 2]);
  });

  it('can be used in arithmetic like any other value', () => {
    const c = compile(`
      "use typeshade";
      const SKY: vec4 = vec4(0.4, 0.6, 0.9, 1.);
      export function f(): vec4 {
        return SKY * 2.;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [])).toEqual([0.8, 1.2, 1.8, 2]);
  });
});

describe('an array module constant', () => {
  it('emits and indexes on both targets', () => {
    const c = compile(`
      "use typeshade";
      const XS: array<f32, 3> = array<f32, 3>(1., 2., 3.);
      export function f(i: i32): f32 {
        return XS[i];
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.wgsl).toContain('const XS: array<f32, 3> = array<f32, 3>(1.0, 2.0, 3.0);');
    expect(c.glsl?.fragment).toContain('const float[3] XS = float[3](1.0, 2.0, 3.0);');
    expect(c.eval('f', [1])).toBe(2);
  });

  it('holds vectors', () => {
    const c = compile(`
      "use typeshade";
      const PAL = array<vec4, 2>(vec4(1., 0., 0., 1.), vec4(0., 1., 0., 1.));
      export function f(i: i32): vec4 {
        return PAL[i];
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [1])).toEqual([0, 1, 0, 1]);
  });

  it('reports its length, so it can bound a loop', () => {
    const c = compile(`
      "use typeshade";
      const XS = array<f32, 4>(1., 2., 3., 4.);
      export function f(): f32 {
        let acc = 0.;
        for (let i: i32 = 0; i < XS.length; i++) {
          acc += XS[i];
        }
        return acc;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [])).toBe(10);
  });
});

describe('what a module constant still is not', () => {
  it('rejects a value that is not constant', () => {
    bothRefuse(
      `"use typeshade";
        const V = vec3(fwidth(1.), 0., 0.);
        export function f(): vec3 {
          return V;
        }
      `,
      TS_CODES.TYPE_MISMATCH,
      'Module const "V" must be constant: a literal, a whole earlier module const, a ' +
        'constructor over those, or arithmetic over those. It may ' +
        'call a math builtin over those, but not a declared function or a derivative, and it ' +
        'cannot read a resource, or take a component, field or element inside a larger expression.',
    );
  });

  it('reports being non-constant, not being the wrong type, for a scalar', () => {
    expect(
      diagnose(`
        const K: f32 = dpdx(1.)
        export function f(): f32 {
          return K;
        }
      `),
    ).toContain('must be constant');
  });

  it('takes a division by a divisor it can prove is zero, with the value of the run-time division', () => {
    const cases: [string, number[]][] = [
      ['const ZERO: f32 = 0.\nconst Y = vec3(1. / ZERO, 0., 0.)', [Infinity, 0, 0]],
      ['const Y = vec3(1. / 0., 0., 0.)', [Infinity, 0, 0]],
      ['const Y = vec3(1. % 0., 0., 0.)', [NaN, 0, 0]],
      ['const A = vec3(1., 2., 3.)\nconst Y = A / vec3(1., 0., 1.)', [1, Infinity, 3]],
    ];
    for (const [src, want] of cases) {
      const c = compile(`"use typeshade";\n${src}\nexport function f(): vec3 { return Y; }`);
      expect(
        c.diagnostics.filter((d) => d.category === 'error'),
        src,
      ).toEqual([]);
      expect(
        bothHalves(`"use typeshade";\n${src}\nexport function f(): vec3 { return Y; }`).editor,
      ).toEqual([]);
      expect(c.wgsl, src).toContain('let _k_Y = ');
      expect(c.eval('f', []), src).toEqual(want);
    }
    const c = compile(`
      "use typeshade";
      const Y = vec3(1. / 4., 0., 0.);
      export function f(): vec3 {
        return Y;
      }
    `);
    expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(c.eval('f', [])).toEqual([0.25, 0, 0]);
  });

  it('follows a reference to an earlier VECTOR const to find the zero', () => {
    const cases: [string, number[]][] = [
      ['const Z = vec3(1., 0., 1.)\nconst A = vec3(1., 2., 3.)\nconst Y = A / Z', [1, Infinity, 3]],
      ['const Z = vec3(1., 0., 1.)\nconst A = vec3(1., 2., 3.)\nconst Y = A % Z', [0, NaN, 0]],
      [
        'const Z = vec3(1., 0., 1.)\nconst W = Z\nconst A = vec3(1., 2., 3.)\nconst Y = A / W',
        [1, Infinity, 3],
      ],
      [
        'const Z = vec3(1., 0., 1.)\nconst W = Z\nconst V = W\nconst A = vec3(1., 2., 3.)\nconst Y = A / V',
        [1, Infinity, 3],
      ],
    ];
    for (const [src, want] of cases) {
      const program = `"use typeshade";\n${src}\nexport function f(): vec3 { return Y; }`;
      const taken = compile(program);
      expect(
        taken.diagnostics.filter((d) => d.category === 'error'),
        src,
      ).toEqual([]);
      expect(bothHalves(program).editor).toEqual([]);
      expect(taken.wgsl, src).toContain('let _k_Y = ');
      expect(taken.eval('f', []), src).toEqual(want);
    }
    for (const src of [
      'const Z = vec3(1., 2., 1.)\nconst A = vec3(2., 4., 6.)\nconst Y = A / Z',
      'const Z = vec3(1., 2., 1.)\nconst W = Z\nconst A = vec3(2., 4., 6.)\nconst Y = A / W',
    ]) {
      const ok = compile(`
        "use typeshade";
        ${src}
        export function f(): vec3 {
          return Y;
        }
      `);
      expect(ok.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(ok.eval('f', [])).toEqual([2, 2, 6]);
    }
  });

  it('rejects an array of arrays, which ANGLE will not take', () => {
    expect(
      diagnose(`
        const G: array<array<f32, 2>, 2> = array<array<f32, 2>, 2>(array<f32, 2>(1., 2.), array<f32, 2>(3., 4.))
        export function f(): f32 {
          return 1.;
        }
      `),
    ).toContain('is neither');
  });

  it('rejects a declared type its value does not have', () => {
    expect(
      diagnose(`
        const V: vec4 = vec3(0., 1., 0.)
        export function f(): vec4 {
          return V;
        }
      `),
    ).toBe('Module const "V" is declared vec4 but its value is vec3.');
  });

  it('rejects a write to it', () => {
    const d = diagnoseFull(`
      const UP = vec3(0., 1., 0.)
      export function f(): vec3 {
        UP = vec3(1., 0., 0.);
        return UP;
      }
    `);
    expect(d.code).toBe('TS8005');
    expect(d.message).toContain('Cannot assign to "UP"');
    expect(d.message).toContain('a module const');
  });

  it('leaves a scalar module const exactly as it was', () => {
    const cs = constsOf(`
      const PI2: f32 = 6.28318
      const N: i32 = 4
      export function f(): f32 {
        return PI2 + f32(N);
      }
    `);
    expect(cs).toEqual([
      { name: 'PI2', type: expect.anything(), wgslValue: 6.28318, cpuValue: 6.28318 },
      { name: 'N', type: expect.anything(), wgslValue: 4, cpuValue: 4 },
    ]);
    expect(cs.every((c) => c.valueExpr === undefined)).toBe(true);
  });
});

describe('a module constant that calls a math builtin', () => {
  const SRC = `const K: f32 = sin(f32(1.))
const HALF: f32 = sin(f32(1.)) * 0.5 + cos(f32(0.))
const N: i32 = max(i32(4), 8)
const UP: vec3 = normalize(vec3(1., 1., 0.))
export function f(): f32 {
  let acc = 0.
  for (let i: i32 = 0; i < N; i++) {
    acc += 1.
  }
  return acc + K + HALF + UP.x
}`;

  it('carries the call as its expression, on every kind of constant', () => {
    const consts = constsOf(SRC);
    expect(consts.map((c) => c.name)).toEqual(['K', 'HALF', 'N', 'UP']);
    for (const c of consts) expect(c.valueExpr).toBeDefined();
    expect(consts[0]!.valueExpr).toMatchObject({ op: 'call', fn: 'sin' });
  });

  it('emits the call on both targets, and the GPU computes it', () => {
    const r = compile(`"use typeshade";\n${SRC}`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('const K: f32 = sin(1.0);');
    expect(r.wgsl).toContain('const HALF: f32 = ((sin(1.0) * 0.5) + cos(0.0));');
    expect(r.wgsl).toContain('const N: i32 = max(4, 8);');
    expect(r.wgsl).toContain('const UP: vec3<f32> = normalize(vec3<f32>(1.0, 1.0, 0.0));');
    expect(r.glsl?.fragment ?? r.glsl?.vertex ?? '').toContain('const float K = sin(1.0);');
  });

  it('knows the value, so an integer one bounds a loop and the oracle agrees', () => {
    const r = compile(`"use typeshade";\n${SRC}`);
    const v = r.eval('f') as number;
    expect(v).toBeCloseTo(8 + Math.sin(1) + (Math.sin(1) * 0.5 + 1) + Math.SQRT1_2, 10);
  });

  it("needs the annotation to agree with the call's type", () => {
    expect(diagnose('const K: i32 = floor(2.7)\nexport function f(): i32 { return K }')).toBe(
      'Module const "K" is i32, but its initializer is f32. Cast it, e.g. i32(...), or change the annotation.',
    );
  });

  it('still refuses a derivative, which has no value outside a fragment', () => {
    expect(diagnose('const K: f32 = fwidth(1.)\nexport function f(): f32 { return K }')).toContain(
      'It may call a math builtin over those, but not a declared function or a derivative',
    );
  });

  it('does not fold a transcendental of an f32 into a JavaScript value', () => {
    const r = compile(
      '"use typeshade";\nconst K: f32 = sin(f32(1.))\nexport function f(): f32 { return K }',
    );
    expect(r.wgsl).not.toContain('0.8414709848078965');
    expect(r.wgsl).toContain('sin(1.0)');
  });

  it('writes the JavaScript value of a transcendental over written numbers', () => {
    const r = compile(
      `"use typeshade";
const K: f32 = sin(1.);
const HALF: f32 = sin(1.) * 0.5 + cos(0.);
export function f(): f32 { return K + HALF; }`,
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('const K: f32 = 0.8414709848078965;');
    expect(r.wgsl).toContain('const HALF: f32 = 1.4207354924039484;');
  });
});

describe('an f32 conversion in a module constant that keeps its call (#2600, #2787)', () => {
  it('keeps the arithmetic of the initializer for each target to compute', () => {
    const { result } = bothTake(`"use typeshade";
const K = i32(max(f32(16777216) + 1 - 16777216, 0.));
const V = [f32(16777216) + 1 - 16777216, 1.];
export function f(x: i32): f32 { switch (x) { case K: return V[0]!; default: return 7.; } }`);
    expect(result.wgsl).toContain('const K: i32 = i32(max((16777217.0 - 16777216.0), 0.0));');
    expect(result.wgsl).toContain('array<f32, 2>((16777217.0 - 16777216.0), 1.0)');
    expect(result.wgsl).toContain('case 1:');
  });
});
