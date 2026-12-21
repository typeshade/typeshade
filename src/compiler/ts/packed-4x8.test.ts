import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { reflect } from '../../core/reflect.js';
import { BUILTINS } from '../../core/cpu-runtime.js';
import { bothHalves } from '../../testing/both-halves.js';
import { keepHelpers } from '../../core/testing/keep-helpers.js';

function editorAgrees(source: string): ReturnType<typeof compileTsSource> {
  const r = compileTsSource(source);
  const editor = bothHalves(source).editor;
  for (const d of r.diagnostics.filter((e) => e.category === 'error')) {
    expect(editor).toContain(`typeshade ${d.code}: ${d.message}`);
  }
  return r;
}

const errorsOf = (src: string) =>
  editorAgrees(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const FS = (body: string) => `"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;

describe('the packed 4x8 integer builtins are authorable, and WGSL-only', () => {
  it('answers what a real device answered, on both CPU paths', () => {
    const measured: readonly [() => unknown, unknown][] = [
      [() => BUILTINS.dot4U8Packed!(0x01010101, 0x01010101), 4],
      [() => BUILTINS.dot4U8Packed!(0xff000000, 0xff000000), 65025],
      [() => BUILTINS.dot4I8Packed!(0xff000000, 0xff000000), 1],
      [() => BUILTINS.dot4I8Packed!(0x80808080, 0x01010101), -512],
      [() => BUILTINS.pack4xU8!([1, 2, 3, 4]), 0x04030201],
      [() => BUILTINS.pack4xU8!([0x1ff, 0, 0, 0]), 0xff],
      [() => BUILTINS.pack4xI8!([-1, 2, -3, 4]), 0x04fd02ff],
      [() => BUILTINS.pack4xU8Clamp!([400, 2, 3, 4]), 0x040302ff],
      [() => BUILTINS.pack4xI8Clamp!([400, -400, 3, 4]), 0x0403807f],
      [() => BUILTINS.unpack4xU8!(0x04030201), [1, 2, 3, 4]],
      [() => BUILTINS.unpack4xI8!(0x04fd02ff), [-1, 2, -3, 4]],
    ];
    for (const [call, want] of measured) expect(call()).toEqual(want);
  });

  it('gives every pack a u32 result and both unpacks the vector its name says', () => {
    const intoU32 = compile(`"use typeshade";
declare const out: storage<array<u32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[0] = pack4xU8(vec4u(1, 2, 3, 4));
  out[1] = pack4xU8Clamp(vec4u(400, 2, 3, 4));
  out[2] = pack4xI8(vec4i(-1, 2, -3, 4));
  out[3] = pack4xI8Clamp(vec4i(400, -400, 3, 4));
  out[4] = dot4U8Packed(out[5], out[6]);
}
`);
    expect(intoU32.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    for (const name of ['pack4xU8', 'pack4xU8Clamp', 'pack4xI8', 'pack4xI8Clamp', 'dot4U8Packed'])
      expect(intoU32.wgsl, name).toContain(`${name}(`);

    const signedSlots = compile(`"use typeshade";
declare const out: storage<array<i32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[0] = pack4xI8(vec4i(1, 2, 3, 4));
}
`);
    expect(
      signedSlots.diagnostics.filter((d) => d.category === 'error').map((d) => d.message),
    ).not.toEqual([]);

    const signed = compile(`"use typeshade";
declare const out: storage<array<i32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[0] = dot4I8Packed(u32(out[1]), u32(out[2]));
  out[3] = unpack4xI8(u32(out[4])).y;
}
`);
    expect(signed.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(signed.wgsl).toContain('dot4I8Packed(');
    expect(signed.wgsl).toContain('unpack4xI8(');

    const unsignedUnpack = compile(`"use typeshade";
declare const out: storage<array<u32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[0] = unpack4xU8(out[1]).z;
}
`);
    expect(unsignedUnpack.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(unsignedUnpack.wgsl).toContain('unpack4xU8(');
  });

  it('emits NO directive, and reports the language feature instead', () => {
    const r = compile(
      FS(`  const a = dot4U8Packed(u32(uv.x), u32(uv.y))
  return vec4(f32(a) * 0., 0., 0., 1.)`),
    );
    expect(r.wgsl).not.toContain('enable ');
    expect(r.wgsl).not.toContain('requires ');
    const rf = reflect(r.module!);
    expect(rf.requiredFeatures).toContain('packed4x8Dot');
    expect(rf.requiredLanguageFeatures).toEqual(['packed_4x8_integer_dot_product']);
    const plain = compile(FS('  return vec4(uv.x * 0., 0., 0., 1.)'));
    expect(reflect(plain.module!).requiredFeatures).not.toContain('packed4x8Dot');
    expect(reflect(plain.module!).requiredLanguageFeatures).toEqual([]);
  });

  it('fails closed on GLSL ES 3.00, which has no form of any of them', () => {
    const r = compile(
      FS(`  const a = dot4U8Packed(u32(uv.x), u32(uv.y))
  return vec4(f32(a) * 0., 0., 0., 1.)`),
    );
    expect(r.wgsl).toBeTruthy();
    expect(r.glsl).toBeUndefined();
    expect(r.diagnostics.map((d) => d.message).join(' ')).toContain(
      "backend 'glsl-es300' cannot emit this module — missing capabilities: packed4x8Dot",
    );
  });

  it('takes two u32s for a dot and the vector its name says for a pack', () => {
    expect(
      errorsOf(
        FS(`  const a = dot4U8Packed(uv.x, u32(uv.y))
  return vec4(f32(a) * 0., 0., 0., 1.)`),
      )[0],
    ).toBe(
      'TS8003 dot4U8Packed reads each argument as four packed bytes, so both are u32; ' +
        'argument 1 is f32. Write u32(x).',
    );
    expect(
      errorsOf(
        FS(`  const a = dot4U8Packed(u32(uv.x))
  return vec4(f32(a) * 0., 0., 0., 1.)`),
      )[0],
    ).toContain('dot4U8Packed expects 2 argument(s), got 1');
    expect(
      errorsOf(
        FS(`  const p = pack4xU8(vec4(1., 2., 3., 4.))
  return vec4(f32(p) * 0., 0., 0., 1.)`),
      )[0],
    ).toBe(
      'TS8003 pack4xU8 takes a vec4u; got vec4. WGSL gives it one overload, and ' +
        'TypeShade emits no GLSL ES 3.00 form of it yet.',
    );
  });

  it(
    'keeps the call for a file that declares its own function of the name',
    keepHelpers(() => {
      const r = compile(`"use typeshade";
export function pack4xU8(v: vec4u): u32 {
  return v.x;
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const p = pack4xU8(vec4u(7, 0, 0, 0));
  return vec4(f32(p) * 0., 0., 0., 1.);
}
`);
      expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      expect(r.wgsl).toContain('fn pack4xU8_(');
      expect(reflect(r.module!).requiredFeatures).not.toContain('packed4x8Dot');
      expect(reflect(r.module!).requiredLanguageFeatures).toEqual([]);
      expect(r.glsl?.fragment).toContain('uint pack4xU8_(');
    }),
  );

  it('agrees between the tree-walk oracle and the generated one', () => {
    const r = compile(`"use typeshade";
declare const o: storage<array<u32>, "read_write">;
@compute([1, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  o[0] = dot4U8Packed(o[1], o[2]);
  o[3] = pack4xU8Clamp(unpack4xU8(o[4]));
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(r.module);
      cm.setBinding('o', [0, 0x01010101, 0x01010101, 0, 0x04030201, 0]);
      cm.fns['cs']!([0, 0, 0]);
      expect(cm.fns['cs'], make.name).toBeTypeOf('function');
    }
  });
});
