import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { BUILTINS, type CpuValue } from '../../core/cpu-runtime.js';
import { startDebugSession } from '../../debug/session.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const U = `class U { k: u32; s: i32; v: vec2i; m: mat4; w: vec4 }
declare const u: uniform<U>`;
const FS = (body: string) => `"use typeshade"
${U}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;
const BINDINGS = {
  u: {
    k: 240,
    s: -8,
    v: [-8, 0],
    m: [2, 0, 0, 0, 1, 3, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    w: [1, 2, 3, 4],
  },
};
const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

function agree(src: string, expected: number[]): ReturnType<typeof compile> {
  const r = compile(src);
  expect(r.diagnostics).toEqual([]);
  for (const make of [compileModule, compileModuleJs]) {
    const cm = make(r.module);
    cm.setBinding('u', BINDINGS.u as unknown as CpuValue);
    expect(cm.fns['fs']!([0, 0]), make.name).toEqual(expected);
  }
  return r;
}
const lines = (text: string | undefined, re: RegExp) =>
  (text ?? '')
    .split('\n')
    .filter((l) => re.test(l))
    .join('\n');

describe('builtin breadth: geometry, matrices and exponents', () => {
  it('reflect, refract and faceForward', () => {
    const r = agree(
      FS(`  const n = vec3(0., 1., 0.)
  const i = normalize(vec3(1., -1., 0.))
  const rf = reflect(i, n)
  const t = refract(i, n, 0.5)
  const f = faceForward(n, i, n)
  return vec4(rf.x + rf.y, t.y, f.y, 1.)`),
      [1.414213562373095, -0.9354143466934853, 1, 1],
    );
    expect(r.wgsl).toContain('let f = faceForward(n, i, n);');
    expect(r.glsl?.fragment).toContain('vec3 f = faceforward(n, i, n);');
    expect(r.glsl?.fragment).toContain('vec3 t = refract(i, n, 0.5);');
  });

  it('transpose and determinant on a mat4', () => {
    const r = agree(
      FS(`  const a = u.m * u.w
  const b = transpose(u.m) * u.w
  return vec4(determinant(u.m), a.x, b.x, b.y)`),
      [6, 4, 2, 7],
    );
    expect(r.wgsl).toContain('transpose(u.m)');
    expect(r.wgsl).toContain('determinant(u.m)');
    expect(r.glsl?.fragment).toContain('determinant(u.m)');
  });

  it('ldexp with a scalar and a vector exponent; a bare literal exponent is an i32', () => {
    const r = agree(
      FS(`  const e = ldexp(f32(1.5), 3)
  const v = ldexp(vec2(1., 2.), vec2i(1, -1))
  return vec4(e, v, 1.)`),
      [12, 2, 1, 1],
    );
    expect(r.wgsl).toContain('let e = ldexp(1.5, 3);');
    expect(r.glsl?.fragment).toContain('vec2 v = _ldexp(vec2(1.0, 2.0), ivec2(1, -1));');
    const written = agree(FS('  return vec4(ldexp(1.5, 3), 0., 0., 1.)'), [12, 0, 0, 1]);
    expect(written.wgsl).toContain('vec4<f32>(12.0, 0.0, 0.0, 1.0)');
  });
});

describe('builtin breadth: the bit builtins', () => {
  it('counts and reversal on a u32, with the GLSL spellings', () => {
    const r = agree(
      FS(`  const a = countOneBits(u.k)
  const b = reverseBits(u.k)
  const c = countLeadingZeros(u.k)
  const d = countTrailingZeros(u.k)
  return vec4(f32(a), f32(b >> 24), f32(c), f32(d))`),
      [4, 15, 24, 4],
    );
    expect(lines(r.glsl?.fragment, /^  uint [abcd] = /)).toBe(
      '  uint a = _popcnt(u.k);\n  uint b = _brev(u.k);\n  uint c = _clz(u.k);\n  uint d = _ctz(u.k);',
    );
    const defs = (r.glsl?.fragment ?? '').match(/^\w+ _\w+\(/gm);
    expect(defs).toEqual([
      'uint _popcnt(',
      'uint _brev(',
      'uint _msb(',
      'uint _clz(',
      'uint _ctz(',
    ]);
    expect(r.glsl?.fragment).toContain('uint _msb(uint x) {');
    expect(r.glsl?.fragment).toContain('  return 31u - _msb(x);');
    expect(r.glsl?.fragment).toContain('  return _popcnt(~x & (x - 1u));');
    expect(compile(FS('  return vec4(f32(u.k), 0., 0., 1.)')).glsl?.fragment).not.toContain(
      '_popcnt',
    );
  });

  it('firstLeadingBit and firstTrailingBit keep the argument type: u32 casts back, i32 does not', () => {
    const r = agree(
      FS(`  const a = firstLeadingBit(u.k)
  const b = firstTrailingBit(u.k)
  const c = firstLeadingBit(u.s)
  const d = firstTrailingBit(u.s)
  return vec4(f32(a), f32(b), f32(c), f32(d))`),
      [7, 4, 2, 3],
    );
    expect(r.glsl?.fragment).toContain('uint a = _msb(u.k);');
    expect(r.glsl?.fragment).toContain('int c = _msb(u.s);');
    expect(r.glsl?.fragment).toContain('int d = _lsb(u.s);');
    expect((r.glsl?.fragment ?? '').match(/^\w+ _\w+\(/gm)).toEqual([
      'uint _msb(',
      'int _msb(',
      'uint _lsb(',
      'int _lsb(',
    ]);
    expect(r.glsl?.fragment).toContain(
      'int _msb(int x) {\n  return int(_msb(uint(x ^ (x >> 31))));\n}',
    );
    expect(r.glsl?.fragment).toContain('int _lsb(int x) {\n  return int(_lsb(uint(x)));\n}');
  });

  it('the zero cases: 32 leading and trailing zeros, all ones for no bit', () => {
    agree(
      FS(`  const z = u.k - 240
  const zi = u.s + 8
  return vec4(f32(countLeadingZeros(z)), f32(countTrailingZeros(z)), f32(firstTrailingBit(zi)), select(0., 1., firstLeadingBit(z) === 4294967295))`),
      [32, 32, -1, 1],
    );
  });

  it('extractBits and insertBits, sign-extended on an i32; bare offsets are u32', () => {
    const r = agree(
      FS(`  const a = extractBits(u.k, 4, 8)
  const b = insertBits(u.k, 15, 4, 4)
  const c = extractBits(u.s, 1, 4)
  return vec4(f32(a), f32(b), f32(c), f32(reverseBits(u.s)))`),
      [15, 240, -4, 536870911],
    );
    expect(r.wgsl).toContain('let a = extractBits(u.k, 4u, 8u);');
    expect(r.wgsl).toContain('let b = insertBits(u.k, 15u, 4u, 4u);');
    expect(r.glsl?.fragment).toContain('uint a = ((u.k >> 4u) & 255u);');
    expect(r.glsl?.fragment).toContain('uint b = _ibits(u.k, 15u, 4u, 4u);');
    expect(r.glsl?.fragment).toContain('int c = ((u.s << 27u) >> 28u);');
    expect(r.glsl?.fragment).not.toContain('_xbits');
    expect(r.glsl?.fragment).toContain('uint _ibits(uint e, uint n, uint o, uint c) {');
  });

  it('extractBits by an offset of the run calls the helper of its type', () => {
    const r = agree(
      FS(`  const at = u.k & 1
  return vec4(f32(extractBits(u.k, at, 8)), f32(extractBits(u.s, at + 1, 4)), 0., 0.)`),
      [240, -4, 0, 0],
    );
    expect(r.glsl?.fragment).toContain('uint _xbits(uint e, uint o, uint c) {');
    expect(r.glsl?.fragment).toContain('int _xbits(int e, uint o, uint c) {');
  });

  it('componentwise over an integer vector, with the vector GLSL spellings', () => {
    const r = agree(
      FS(`  const a = countLeadingZeros(u.v)
  const b = firstLeadingBit(u.v)
  const c = countTrailingZeros(u.v)
  const d = countOneBits(u.v)
  return vec4(f32(a.x), f32(b.x), f32(c.y), f32(d.x))`),
      [0, 2, 32, 29],
    );
    expect(r.glsl?.fragment).toContain('ivec2 a = _clz(u.v);');
    expect(r.glsl?.fragment).toContain('ivec2 b = _msb(u.v);');
    expect(r.glsl?.fragment).toContain('ivec2 c = _ctz(u.v);');
    expect(r.glsl?.fragment).toContain('ivec2 d = _popcnt(u.v);');
    expect(r.glsl?.fragment).toContain('uvec2 _msb(uvec2 x) {');
    expect(r.glsl?.fragment).toContain(
      '  uvec2 s = uvec2(greaterThanEqual(x, uvec2(0x10000u))) << 4u;',
    );
    expect(r.glsl?.fragment).toContain('  return r - uvec2(equal(x, uvec2(0u)));');
    expect(r.glsl?.fragment).toContain('ivec2 _clz(ivec2 x) {\n  return ivec2(_clz(uvec2(x)));\n}');
  });
});

describe('builtin breadth: the coarse and fine derivatives', () => {
  it('spell as the granularity-free derivative on GLSL and stay fragment-only', () => {
    const r = compile(
      FS(
        `  return vec4(dpdxCoarse(uv.x) + dpdyFine(uv.y) + fwidthCoarse(uv.x), fwidthFine(uv).x, 0., 1.)`,
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain(
      'dpdxCoarse(uv.x) + dpdyFine(uv.y)) + fwidthCoarse(uv.x)), fwidthFine(uv).x',
    );
    expect(r.glsl?.fragment).toContain('dFdx(uv.x) + dFdy(uv.y)) + fwidth(uv.x)), fwidth(uv).x');
    expect(() => compileModule(r.module).fns['fs']!([0, 0])).toThrow(
      "'dpdxCoarse' is not supported yet on the CPU tier (Rule 8.24)",
    );
    expect(r.eval('fs', [[0.5, 0.5]])).toEqual([0, 0, 0, 1]);
    expect(
      errorsOf(`"use typeshade";
@vertex export function vs(vi: builtin<"vertex_index">): vec4 {
  return vec4(dpdyCoarse(f32(vi)));
}
`),
    ).toEqual(['TS8099 "dpdyCoarse" is only valid in a fragment shader; "vs" is a vertex entry.']);
  });

  it('a function the file declares under one of the names keeps the call', () => {
    const r = compile(`"use typeshade";
function reflect(a: vec3, b: vec3): vec3 {
  return a + b;
}
@fragment export function fs(): vec4 {
  return vec4(reflect(vec3(1.), vec3(2.)), 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).not.toContain('reflect(');
    expect(r.eval('fs', [])).toEqual([3, 3, 3, 1]);
  });
});

describe('the bit-level builtins: pack, unpack, bitcast and quantizeToF16', () => {
  const value = (body: string): number[] => {
    const r = compile(`"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const out: number[][] = [];
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(r.module);
      out.push(cm.fns['fs']!([0, 0]) as number[]);
    }
    expect(out[0], 'the two CPU paths must agree').toEqual(out[1]);
    return out[0]!;
  };

  it('quantizeToF16 keeps a value binary16 holds and rounds one it does not', () => {
    expect(value('  return vec4(quantizeToF16(1.0009765625), 0., 0., 1.)')[0]).toBe(1.0009765625);
    expect(value('  return vec4(quantizeToF16(1.00048828125), 0., 0., 1.)')[0]).toBe(1);
    expect(value('  return vec4(quantizeToF16(65504.), 0., 0., 1.)')[0]).toBe(65504);
    expect(value('  return vec4(quantizeToF16(1e-8), 0., 0., 1.)')[0]).toBe(0);
  });

  it('quantizeToF16 takes a vector, one id per width', () => {
    const r = compile(`"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return quantizeToF16(vec4(uv, 1.0009765625, 1.));
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('quantizeToF16(vec4<f32>(uv, 1.0009765625, 1.0))');
    expect(r.glsl?.fragment).toContain('unpackHalf2x16(packHalf2x16(');
    expect(
      value(
        '  const q = quantizeToF16(vec2(1.0009765625, 1.00048828125))\n  return vec4(q, 0., 1.)',
      ),
    ).toEqual([1.0009765625, 1, 0, 1]);
  });

  const packs = (expr: string, expected: number): void => {
    expect(
      value(`  return vec4(select(0., 1., ${expr} === u32(${expected})), 0., 0., 1.)`)[0],
    ).toBe(1);
  };

  it('pack2x16float packs component 0 into the low half, as both specs say', () => {
    packs('pack2x16float(vec2(1., 0.))', 0x00003c00);
    packs('pack2x16float(vec2(0., 1.))', 0x3c000000);
  });

  it('the 4x8 snorm pair round-trips through the sign-extended bytes', () => {
    packs('pack4x8snorm(vec4(1., -1., 0., 1.))', 0x7f00817f);
    expect(value('  return unpack4x8snorm(pack4x8snorm(vec4(1., -1., 0., 1.)))')).toEqual([
      1, -1, 0, 1,
    ]);
    packs('pack4x8unorm(vec4(1., -1., 0., 1.))', 0xff0000ff);
  });

  it('rounds the pack scale in f32, which is where a GPU rounds it', () => {
    const lowByte = (u: unknown): number => (u as number) & 0xff;
    expect(lowByte(BUILTINS.pack4x8unorm!([0.8098039031028748, 0, 0, 0]))).toBe(207);
    expect(lowByte(BUILTINS.pack4x8unorm!([0.9196078181266785, 0, 0, 0]))).toBe(235);
    expect(Math.round(0.8098039031028748 * 255) & 0xff).toBe(206);

    const low16 = (u: unknown): number => (u as number) & 0xffff;
    expect(low16(BUILTINS.pack2x16unorm!([0.5000152587890625, 0]))).toBe(32769);
    expect(Math.round(0.5000152587890625 * 65535)).toBe(32768);
    expect(low16(BUILTINS.pack2x16snorm!([0.500030517578125, 0]))).toBe(16385);
    expect(Math.round(0.500030517578125 * 32767)).toBe(16384);
  });

  it('bitcast reads the same 32 bits the other way, and round-trips', () => {
    packs('bitcast<u32>(1.)', 0x3f800000);
    expect(value('  return vec4(bitcast<f32>(u32(1065353216)), 0., 0., 1.)')[0]).toBe(1);
    expect(value('  return vec4(bitcast<f32>(bitcast<u32>(0.15625)), 0., 0., 1.)')[0]).toBe(
      0.15625,
    );
  });

  it('bitcast takes a vector, each component read as the scalar form reads it', () => {
    const r = compile(`"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = bitcast<vec2u>(uv);
  const b = bitcast<vec3u>(vec3(uv, 1.));
  const c = bitcast<vec4u>(vec4(uv, 0., 1.));
  const d = bitcast<vec4>(c);
  return d + vec4(f32(a.x + b.z), 0., 0., 0.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    for (const spelling of [
      'bitcast<vec2<u32>>(uv)',
      'bitcast<vec3<u32>>(vec3<f32>(uv, 1.0))',
      'bitcast<vec4<u32>>(vec4<f32>(uv, 0.0, 1.0))',
      'bitcast<vec4<f32>>(c)',
    ])
      expect(r.wgsl, spelling).toContain(spelling);
    expect(r.glsl?.fragment).toMatch(/uvec2 a = floatBitsToUint\(/);
    expect(r.glsl?.fragment).toMatch(/uvec3 b = floatBitsToUint\(/);
    expect(r.glsl?.fragment).toMatch(/uvec4 c = floatBitsToUint\(/);
    expect(r.glsl?.fragment).toMatch(/vec4 d = uintBitsToFloat\(c\)/);

    packs('bitcast<vec4u>(vec4(1., 0.15625, 0., -2.)).x', 0x3f800000);
    packs('bitcast<vec4u>(vec4(1., 0.15625, 0., -2.)).y', 0x3e200000);
    packs('bitcast<vec4u>(vec4(1., 0.15625, 0., -2.)).w', 0xc0000000);
    packs('bitcast<vec2u>(vec2(0.15625, 1.)).y', 0x3f800000);
    packs('bitcast<vec3u>(vec3(0., 0., 0.15625)).z', 0x3e200000);
    expect(value('  return bitcast<vec4>(bitcast<vec4u>(vec4(0.15625, -2., 1., 0.5)))')).toEqual([
      0.15625, -2, 1, 0.5,
    ]);
    expect(value('  return vec4(bitcast<vec2>(vec2u(u32(1065353216), u32(0))), 0., 1.)')).toEqual([
      1, 0, 0, 1,
    ]);
    expect(
      value('  return vec4(bitcast<vec3>(vec3u(u32(0), u32(0), u32(1065353216))), 1.)'),
    ).toEqual([0, 0, 1, 1]);
  });

  it('agrees with the spec value on the six the round trips do not pin', () => {
    packs('pack2x16unorm(vec2(1., 0.))', 0x0000ffff);
    expect(value('  return vec4(unpack2x16unorm(u32(4294901760)), 0., 1.)')).toEqual([0, 1, 0, 1]);
    packs('pack2x16snorm(vec2(1., -1.))', 0x80017fff);
    expect(value('  return vec4(unpack2x16snorm(pack2x16snorm(vec2(1., -1.))), 0., 1.)')).toEqual([
      1, -1, 0, 1,
    ]);
    expect(value('  return vec4(unpack2x16float(u32(15360)), 0., 1.)')).toEqual([1, 0, 0, 1]);
    expect(value('  return unpack4x8unorm(u32(255))')).toEqual([1, 0, 0, 0]);
  });

  it('spells each one on both targets', () => {
    const r = compile(`"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = pack4x8unorm(vec4(uv, 0., 1.));
  const b = pack4x8snorm(vec4(uv, 0., 1.));
  const c = pack2x16float(uv);
  const d = pack2x16unorm(uv);
  const e = pack2x16snorm(uv);
  const f = unpack4x8unorm(a) + unpack4x8snorm(b);
  const g = unpack2x16float(c) + unpack2x16unorm(d) + unpack2x16snorm(e);
  return f + vec4(g, 0., 0.) + vec4(f32(bitcast<u32>(uv.x)), quantizeToF16(uv.y), 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const wgsl = r.wgsl ?? '';
    for (const spelling of [
      'pack4x8unorm(',
      'pack4x8snorm(',
      'pack2x16float(',
      'pack2x16unorm(',
      'pack2x16snorm(',
      'unpack4x8unorm(',
      'unpack4x8snorm(',
      'unpack2x16float(',
      'unpack2x16unorm(',
      'unpack2x16snorm(',
      'bitcast<u32>(',
      'quantizeToF16(',
    ])
      expect(wgsl, spelling).toContain(spelling);
    const glsl = r.glsl?.fragment ?? '';
    expect(glsl).toContain('packHalf2x16(');
    expect(glsl).toContain('packUnorm2x16(');
    expect(glsl).toContain('packSnorm2x16(');
    expect(glsl).toContain('floatBitsToUint(');
    expect(glsl).not.toContain('packSnorm4x8(');
    expect(glsl).not.toContain('quantizeToF16(');
  });

  it('refuses the wrong shape, naming the one overload each has', () => {
    expect(errorsOf(FS('  return vec4(f32(pack4x8unorm(uv)), 0., 0., 1.)'))).toEqual([
      'TS8003 pack4x8unorm takes a vec4; got vec2. WGSL gives it one overload, and GLSL ES 3.00 the same.',
    ]);
    expect(errorsOf(FS('  return unpack2x16float(uv)'))).toEqual([
      'TS8003 unpack2x16float takes a u32; got vec2. WGSL gives it one overload, and GLSL ES 3.00 the same.',
    ]);
    expect(errorsOf(FS('  return vec4(f32(quantizeToF16(u.k)), 0., 0., 1.)'))).toEqual([
      'TS8003 quantizeToF16 takes an f32 or a vector of them; got u32.',
    ]);
    expect(errorsOf(FS('  return vec4(f32(bitcast(uv.x)), 0., 0., 1.)'))).toEqual([
      'TS8003 bitcast needs the type to read the bits as: u32 or f32, or a vector of them, bitcast<u32>(x), bitcast<f32>(x), bitcast<vec4u>(v), bitcast<vec4>(v). Those are the element types the IR carries today; the signed forms are not here yet.',
    ]);
    expect(errorsOf(FS('  return vec4(f32(bitcast<i32>(uv.x)), 0., 0., 1.)'))).toEqual([
      'TS8003 bitcast needs the type to read the bits as: u32 or f32, or a vector of them, bitcast<u32>(x), bitcast<f32>(x), bitcast<vec4u>(v), bitcast<vec4>(v); got bitcast<i32>. Those are the element types the IR carries today; the signed forms are not here yet.',
    ]);
    expect(errorsOf(FS('  return vec4(vec3(bitcast<vec3u>(vec4(uv, 0., 1.))), 1.)'))).toEqual([
      'TS8003 bitcast<vec3u> reads the bits of a vec3; got vec4. A bitcast reinterprets 32 bits, it does not convert: vec3u(x) is the conversion.',
    ]);
    expect(errorsOf(FS('  return bitcast<vec4>(vec4(uv, 0., 1.))'))).toEqual([
      'TS8003 bitcast<vec4> reads the bits of a vec4u; got vec4. A bitcast reinterprets 32 bits, it does not convert: vec4(x) is the conversion.',
    ]);
    expect(errorsOf(FS('  return vec4(f32(bitcast<u32>(u.k)), 0., 0., 1.)'))).toEqual([
      'TS8003 bitcast<u32> reads the bits of an f32; got u32. A bitcast reinterprets 32 bits, it does not convert: u32(x) is the conversion.',
    ]);
  });

  it('a bare number in an unpack is retargeted, as every integer position is', () => {
    const r = compile(`"use typeshade";
@fragment export function fs(): vec4 {
  return vec4(unpack2x16unorm(65536), 0., 1.);
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('unpack2x16unorm(65536u)');
  });
});

describe('the integer abs and dot spell GLSL forms that exist', () => {
  const bothOf = (body: string): { wgsl: string; glsl: string } => {
    const r = compile(`"use typeshade"
${U}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error').map((d) => d.message)).toEqual([]);
    return { wgsl: r.wgsl ?? '', glsl: r.glsl?.fragment ?? '' };
  };

  it('abs on an unsigned value is the identity on GLSL, and still abs on WGSL', () => {
    const { wgsl, glsl } = bothOf(
      '  const uv3 = vec3u(u.k, u.k, u.k)\n  const a = abs(uv3)\n  const b = abs(u.k)\n' +
        '  return vec4(f32(a.x) + f32(b), 0., 0., 1.)',
    );
    expect(wgsl).toContain('abs(uv3)');
    expect(wgsl).toContain('abs(u.k)');
    expect(glsl).toContain('uvec3 a = uv3;');
    expect(glsl).toContain('uint b = u.k;');
  });

  it('abs on a SIGNED integer keeps the portable spelling on both', () => {
    const { wgsl, glsl } = bothOf('  const a = abs(u.v)\n  return vec4(f32(a.x), 0., 0., 1.)');
    expect(wgsl).toContain('abs(u.v)');
    expect(glsl).toContain('abs(u.v)');
  });

  it('an integer dot becomes a _idot helper on GLSL, one overload per type used', () => {
    const { wgsl, glsl } = bothOf(
      '  const uv3 = vec3u(u.k, u.k, u.k)\n  const a = dot(u.v, u.v)\n  const b = dot(uv3, uv3)\n' +
        '  return vec4(f32(a) + f32(b), 0., 0., 1.)',
    );
    expect(wgsl).toContain('dot(u.v, u.v)');
    expect(wgsl).toContain('dot(uv3, uv3)');
    expect(glsl).toContain('_idot(u.v, u.v)');
    expect(glsl).toContain('_idot(uv3, uv3)');
    expect(glsl).toContain('int _idot(ivec2 a, ivec2 b) {');
    expect(glsl).toContain('uint _idot(uvec3 a, uvec3 b) {');
    expect(glsl).toContain('return a.x * b.x + a.y * b.y + a.z * b.z;');
  });

  it('a float dot keeps the portable spelling, and no helper is emitted for it', () => {
    const { wgsl, glsl } = bothOf('  const a = dot(uv, uv)\n  return vec4(a, 0., 0., 1.)');
    expect(wgsl).toContain('dot(uv, uv)');
    expect(glsl).toContain('dot(uv, uv)');
    expect(glsl).not.toContain('_idot');
  });

  it('an integer literal first in an integer-only builtin is typed i32', () => {
    const { wgsl, glsl } = bothOf(
      '  const a = countOneBits(5)\n  const b = reverseBits(5)\n  return vec4(f32(a) + f32(b), 0., 0., 1.)',
    );
    expect(wgsl).toContain('countOneBits(5)');
    expect(wgsl).toContain('reverseBits(5)');
    expect(glsl).toContain('_popcnt(5)');
    expect(errorsOf(FS('  return vec4(f32(countOneBits(5.)), 0., 0., 1.)'))[0]).toBe(
      'TS8036 countOneBits takes an i32 or u32, or a vector of them; got f32.',
    );
  });
});

describe('the oracle answers the scalar and wrapping forms the GPU does', () => {
  const value = (body: string): number[] => {
    const r = compile(`"use typeshade"
@fragment export function fs(): vec4 {
${body}
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const out: number[][] = [];
    for (const make of [compileModule, compileModuleJs]) {
      out.push(make(r.module).fns['fs']!([]) as number[]);
    }
    expect(out[0], 'the two CPU paths must agree').toEqual(out[1]);
    return out[0]!;
  };

  it('length and distance on a scalar are abs, where the oracle used to throw', () => {
    expect(value('  return vec4(length(-3.), distance(1., 4.), 0., 1.)')).toEqual([3, 3, 0, 1]);
  });

  it('abs of the smallest i32 is itself, as it is on both targets (#154, oracle)', () => {
    expect(value('  const m: i32 = -2147483648\n  return vec4(f32(abs(m)), 0., 0., 1.)')).toEqual([
      -2147483648, 0, 0, 1,
    ]);
  });

  it('so is its negation, and each lane of an integer vector, on every CPU walk', () => {
    const body =
      '  const m: i32 = -2147483648\n  const v = abs(vec2i(m, -3))\n  const n = -m\n  return vec4(f32(n), f32(v.x), f32(v.y), 1.)';
    expect(value(body)).toEqual([-2147483648, -2147483648, 3, 1]);
    const src = `"use typeshade"\n@fragment export function fs(): vec4 {\n${body}\n}\n`;
    const stepped = startDebugSession(compile(src).module, 'fs', [], { precision: 'f64' });
    stepped.continue();
    expect(stepped.result).toEqual([-2147483648, -2147483648, 3, 1]);
    const service = createTypeshadeLanguageService();
    service.openDocument('a.ts', src);
    expect(service.getDiagnostics('a.ts')).toEqual([]);
    const at = service.positionAt('a.ts', src.indexOf('const n') + 'const '.length);
    expect(service.getHover('a.ts', at)?.contents).toMatch(/\bn: i32\b/);
  });

  it('and the float of that magnitude keeps its real answer', () => {
    expect(value('  const m: f32 = -2147483648.\n  return vec4(abs(m), 0., 0., 1.)')).toEqual([
      2147483648, 0, 0, 1,
    ]);
  });

  it('an integer dot is an integer on the CPU too', () => {
    expect(value('  const a = vec3i(1, 2, 3)\n  return vec4(f32(dot(a, a)), 0., 0., 1.)')).toEqual([
      14, 0, 0, 1,
    ]);
  });
});
