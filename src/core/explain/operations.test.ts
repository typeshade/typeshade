import { describe, expect, it } from 'bun:test';
import { costIn, explained } from '../../testing/explained.js';
import { BUILTIN_IDS } from '../builtin-ids.js';
import { isMathCall, operationOf } from './operations.js';

const MATH_CALLS = `abs absU acos acosh all any asin asinh atan atan2 atanh ceil clamp cos cosh
  countLeadingZeros countOneBits countTrailingZeros cross degrees determinant distance dot
  dot4I8Packed dot4U8Packed dotI dotU dpdx dpdxCoarse dpdxFine dpdy dpdyCoarse dpdyFine exp exp2
  extractBits f64Cbrt f64Expm1 f64Log10 f64Log1p faceForward firstLeadingBit firstTrailingBit floor
  fma fract fwidth fwidthCoarse fwidthFine insertBits inverseSqrt ldexp length log log2 max min mix
  mod normalize pack2x16float pack2x16snorm pack2x16unorm pack4x8snorm pack4x8unorm pack4xI8
  pack4xI8Clamp pack4xU8 pack4xU8Clamp pow quantizeToF16 quantizeToF16Vec2 quantizeToF16Vec3
  quantizeToF16Vec4 radians reflect refract reverseBits round saturate sign sin sinh smoothstep
  sqrt step tan tanh transpose trunc unpack2x16float unpack2x16snorm unpack2x16unorm
  unpack4x8snorm unpack4x8unorm unpack4xI8 unpack4xU8`.split(/\s+/);

const shader = (body: string, before = ''): string => `"use typeshade";
class U { n: i32; k: f32; v: vec4; }
declare const u: uniform<U>;
declare const t: texture_2d<f32>;
declare const s: sampler;
declare const xs: storage<f32[]>;
${before}
@fragment
export function fs(p: builtin<"position">): vec4 {
  let a = p.x;
  let n = u.n;
${body}
  return vec4(a);
}
`;

const counted = (body: string, before = '') => {
  const { mathCalls, arithmetic } = costIn(explained(shader(body, before)), 'wgsl').operations;
  return [mathCalls.value, arithmetic.value];
};

describe('which builtin is a math call', () => {
  it('lists every builtin of the compiler, so a new one is a math call only on purpose', () => {
    expect([...BUILTIN_IDS].filter(isMathCall).sort()).toEqual([...MATH_CALLS].sort());
  });

  it('leaves out each conversion, choice, read, atomic, subgroup operation and barrier', () => {
    const rest = [...BUILTIN_IDS].filter((id) => !isMathCall(id));
    expect(rest).toEqual(
      expect.arrayContaining(['~', 'select', 'f32', 'i32', 'u32', 'f64', 'bitcastU32']),
    );
    const others =
      /^(?:~|select|[fiu](?:32|64)|f64(?:Parts|FromParts|Guard)|bitcast|texture|storageFetch|arrayLength|workgroupUniformLoad|atomic|subgroup|(?:storage|texture|workgroup)Barrier)/;
    expect(rest.filter((id) => !others.test(id))).toEqual([]);
  });
});

describe('the operations of a program', () => {
  it('counts each operator of arithmetic once, on a scalar or a vector', () => {
    for (const body of [
      'a = a + 1.;',
      'a = a - 1.;',
      'a = a * 2.;',
      'a = a / 2.;',
      'a = a % 2.;',
      'a = -a;',
      'a = f32(n & 3);',
      'a = f32(n | 3);',
      'a = f32(n ^ 3);',
      'a = f32(n << 2);',
      'a = f32(n >> 2);',
      'a = f32(~n);',
      'a += 1.;',
      'n -= 1; a = f32(n);',
      'const v = u.v * u.v; a = v.x;',
    ])
      expect({ body, counted: counted(body) }).toEqual({
        body,
        counted: [0, 1],
      });
  });

  it('counts each comparison and each logical operator', () => {
    expect(counted('if (a == 1. || a != 2.) { discard; }')).toEqual([0, 3]);
    expect(counted('if (a < 1. && a <= 2.) { discard; }')).toEqual([0, 3]);
    expect(counted('if (!(a > 1.) && a >= 2.) { discard; }')).toEqual([0, 4]);
  });

  it('counts a math call once, also on a vector, and its operands', () => {
    expect(counted('a = sin(a * 2.);')).toEqual([1, 1]);
    expect(counted('a = dot(u.v.xyz, u.v.xyz) + length(u.v);')).toEqual([2, 1]);
    expect(counted('a = mix(a, 1., 0.5);')).toEqual([1, 0]);
  });

  it('counts none of what it does not name', () => {
    for (const body of [
      'a = f32(n);',
      'const v = vec4(a, a, a, a); a = v.y;',
      'a = u.v.x;',
      'const q = [a, 1.]; a = q[1];',
      'a = xs[2];',
      'a = a > 1. ? a : u.k;',
      'a = -1.;',
      'a = textureSample(t, s, p.xy).x;',
      'a = f32(textureDimensions(t).x);',
      'switch (n) { case 1: { a = u.k; break; } default: { a = u.v.x; } }',
    ])
      expect({ body, counted: counted(body) }).toEqual({
        body,
        counted: body.includes('?') ? [0, 1] : [0, 0],
      });
  });

  it('counts no value of a module constant, and a constant computed from literals once read', () => {
    expect(counted('a = K;', 'const K = 2. * 3.;')).toEqual([0, 0]);
  });

  it('counts the minus sign of a literal in neither number', () => {
    for (const body of ['a = -1.;', 'a = -1. * a;']) {
      const { writtenOperations } = explained(shader(body)).entries[0]!;
      expect(writtenOperations.arithmetic.value).toBe(body.includes('*') ? 1 : 0);
    }
  });

  it('counts no math call for a function of the host', () => {
    const before = 'declare function hosted(x: f32): f32;';
    const cost = explained(shader('a = hosted(a);', before)).entries[0]!;
    expect(cost.writtenOperations.mathCalls.value).toBe(0);
    if (!('loops' in cost.wgsl)) throw new Error(JSON.stringify(cost.wgsl));
    expect(cost.wgsl.operations.mathCalls.value).toBe(0);
  });

  it('counts no call that is marked as a host call, also with no declaration on it', () => {
    const call = {
      op: 'call',
      type: { kind: 'scalar', scalar: 'f32' },
      fn: 'sin',
      args: [],
    } as const;
    expect(operationOf(call)).toBe('mathCalls');
    expect(operationOf({ ...call, host: true })).toBeUndefined();
  });

  it('counts ** as the math call pow', () => {
    expect(counted('a = a ** u.k;')).toEqual([1, 0]);
  });

  it('counts no math call for a function of the author with the name of a builtin', () => {
    const before = 'function step(x: f32): f32 { return x * 2.; }';
    expect(counted('a = step(a) + step(a + 1.);', before)).toEqual([0, 4]);
    const cost = explained(shader('a = step(a);', before)).entries[0]!;
    expect(cost.writtenOperations.mathCalls.value).toBe(0);
    expect(cost.writtenOperations.arithmetic.value).toBe(1);
  });

  it('counts a choice that GLSL spells as mix in neither target', () => {
    const cost = explained(shader('a = a > 1. ? u.k : a * 2.;'));
    for (const target of ['wgsl', 'glsl'] as const) {
      const { mathCalls, arithmetic } = costIn(cost, target).operations;
      expect([mathCalls.value, arithmetic.value]).toEqual([0, 2]);
    }
  });
});
