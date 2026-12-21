import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

function compiled(source: string) {
  const c = compile(`"use typeshade"\n${source}`);
  expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return c;
}

function diagnose(source: string): { code?: string; message: string } {
  const r = compileTsSource(`"use typeshade"\n${source}`);
  const errors = r.diagnostics.filter((d) => d.category === 'error');
  expect(errors.length, 'expected a diagnostic, got none').toBeGreaterThan(0);
  expect(new Set(errors.map((d) => d.message)).size, errors.map((d) => d.message).join('\n')).toBe(
    errors.length,
  );
  return { code: errors[0]!.code, message: errors[0]!.message };
}

const VARYINGS = `interface VsOut {
  pos: builtin<"position">
  id: location<0, u32>
  uv: location<1, vec2>
}
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), id: vi, uv: vec2(0., 0.) }
}
@fragment export function fs(v: VsOut): vec4 { return vec4(f32(v.id), v.uv, 1.) }`;

describe('an integer varying is flat, because neither target can interpolate one', () => {
  it('emits @interpolate(flat) on every integer varying and GLSL keeps flat', () => {
    const c = compiled(VARYINGS);
    expect(c.wgsl).toContain('@location(0) @interpolate(flat) id: u32,');
    expect(c.wgsl).toContain('@location(1) uv: vec2<f32>,');
    expect(c.glsl!.vertex).toContain('flat out uint id;');
    expect(c.glsl!.fragment).toContain('flat in uint id;');
    expect(c.glsl!.fragment).toContain('in vec2 uv;');
  });

  it('derives it from the type, for a vector and for a fragment input alike', () => {
    const c = compiled(`interface VsOut {
  pos: builtin<"position">
  cell: location<0, vec2u>
  sign: location<1, i32>
}
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), cell: vec2u(1, 2), sign: -1 }
}
@fragment export function fs(v: VsOut): vec4 {
  return vec4(f32(v.cell.x), f32(v.cell.y), f32(v.sign), 1.)
}`);
    expect(c.wgsl).toContain('@location(0) @interpolate(flat) cell: vec2<u32>,');
    expect(c.wgsl).toContain('@location(1) @interpolate(flat) sign: i32,');
    expect(c.glsl!.fragment).toContain('flat in uvec2 cell;');
    expect(c.glsl!.fragment).toContain('flat in int sign_;');
  });
});

describe('a varying spelled as a bare entry parameter, not a struct field', () => {
  const VS = `interface VsOut {
  pos: builtin<"position">
  id: location<0, u32>
  uv: location<1, vec2>
}
@vertex export function vs(vi: builtin<"vertex_index">): VsOut {
  return { pos: vec4(0., 0., 0., 1.), id: vi, uv: vec2(0., 0.) }
}`;

  it('derives flat for an integer varying taken as a parameter', () => {
    const c = compiled(`${VS}
@fragment export function fs(id: location<0, u32>, uv: location<1, vec2>): vec4 {
  return vec4(f32(id), uv, 1.)
}`);
    expect(c.wgsl).toContain('fn fs(@location(0) @interpolate(flat) id: u32');
    expect(c.wgsl).toContain('@location(1) uv: vec2<f32>');
    expect(c.glsl!.fragment).toContain('flat in uint id;');
  });

  it('carries an @interpolate written on a parameter to both targets', () => {
    const c = compiled(`interface VsOut {
  pos: builtin<"position">
  uv: location<0, vec2, { interpolate: ["perspective", "centroid"] }>
}
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) } }
@fragment export function fs(uv: location<0, vec2, { interpolate: ["perspective", "centroid"] }>): vec4 {
  return vec4(uv, 0., 1.)
}`);
    expect(c.wgsl).toContain('@location(0) @interpolate(perspective, centroid) uv: vec2<f32>');
    expect(c.glsl!.fragment).toContain('smooth centroid in vec2 uv;');
  });

  it('refuses two parameters at one location, and interpolate on a builtin parameter', () => {
    const decorated = `"use typeshade";
@vertex export function vs(): vec4 { return vec4(0., 0., 0., 1.); }
@fragment export function fs(@location(0) a: f32, @location(0) b: f32): vec4 {
  return vec4(a, b, 0., 1.);
}`;
    const clash = `"use typeshade";
@vertex export function vs(): vec4 { return vec4(0., 0., 0., 1.); }
@fragment export function fs(a: location<0, f32>, b: location<0, f32>): vec4 {
  return vec4(a, b, 0., 1.);
}`;
    const said =
      'TS8010 "fs" puts "a" and "b" both at location<0, …>; each slot carries one value.';
    const read = (source: string) => {
      const errors = compileTsSource(source).diagnostics.filter((d) => d.category === 'error');
      return {
        rows: errors.map((d) => `${d.code} ${d.message}`),
        lines: errors.map((d) => source.slice(0, d.start).split('\n').length),
      };
    };
    const { rows, lines } = read(clash);
    expect(rows).toContain(said);
    expect(read(decorated)).toEqual({ rows, lines });
    expect(lines).toEqual([3, 3, 3]);
    const service = createTypeshadeLanguageService();
    service.openDocument('c.ts', clash);
    expect(
      service
        .getDiagnostics('c.ts')
        .filter((d) => d.source === 'typeshade')
        .map((d) => `${d.code} ${d.message}`),
    ).toEqual(rows);
    expect(
      diagnose(`@vertex export function vs(vi: builtin<"vertex_index", { interpolate: "flat" }>): vec4 {
  return vec4(f32(vi), 0., 0., 1.)
}`).message,
    ).toBe(
      'The interpolate option belongs on a location<…> parameter: it says how a VARYING is ' +
        'interpolated, and a builtin<…> carries its own rule.',
    );
  });
});

describe('@interpolate, @invariant and @blend_src', () => {
  it('passes @interpolate and @invariant through on WGSL and as qualifiers on GLSL', () => {
    const c = compiled(`interface VsOut {
  pos: builtin<"position", { invariant: true }>
  uv: location<0, vec2, { interpolate: ["perspective", "centroid"] }>
}
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) } }
@fragment export function fs(v: VsOut): vec4 { return vec4(v.uv, 0., 1.) }`);
    expect(c.wgsl).toContain('@invariant @builtin(position) pos: vec4<f32>,');
    expect(c.wgsl).toContain('@location(0) @interpolate(perspective, centroid) uv: vec2<f32>,');
    expect(c.glsl!.vertex).toContain('invariant gl_Position;');
    expect(c.glsl!.vertex).toContain('smooth centroid out vec2 uv;');
    expect(c.glsl!.fragment).toContain('smooth centroid in vec2 uv;');
  });

  it('fails GLSL closed for the two interpolations it does not have', () => {
    for (const arg of ['"linear"', '["perspective", "sample"]']) {
      const c = compiled(`interface VsOut {
  pos: builtin<"position">
  uv: location<0, vec2, { interpolate: ${arg} }>
}
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) } }
@fragment export function fs(v: VsOut): vec4 { return vec4(v.uv, 0., 1.) }`);
      expect(c.wgsl, arg).toContain('@interpolate(');
      expect(c.glsl, arg).toBeUndefined();
    }
  });

  it('derives dualSourceBlending from @blend_src and emits the directive', () => {
    const c = compiled(`interface Out {
  color: location<0, vec4, { blend_src: 0 }>
  mask: location<0, vec4, { blend_src: 1 }>
}
@fragment export function fs(): Out { return { color: vec4(1., 1., 1., 1.), mask: vec4(0., 0., 0., 0.) } }`);
    expect(c.wgsl).toContain('enable dual_source_blending;');
    expect(c.wgsl).toContain('@location(0) @blend_src(0) color: vec4<f32>,');
    expect(c.wgsl).toContain('@location(0) @blend_src(1) mask: vec4<f32>,');
    expect(c.glsl).toBeUndefined();
  });
});

describe('the entry IO shapes that are refused, one sentence each', () => {
  it('refuses a bool varying', () => {
    const d = diagnose(`class VsOut { @builtin("position") pos: vec4; @location(0) ok: bool }
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), ok: true } }
@fragment export function fs(v: VsOut): vec4 { return vec4(1.) }`);
    expect(d.code).toBe(TS_CODES.TYPE_MISMATCH);
    expect(d.message).toContain('a numeric scalar or a numeric vector');
  });

  it('refuses two members at one @location', () => {
    const d = diagnose(`class VsOut {
  @builtin("position") pos: vec4
  @location(0) a: vec2
  @location(0) b: vec2
}
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), a: vec2(0., 0.), b: vec2(0., 0.) }
}
@fragment export function fs(v: VsOut): vec4 { return vec4(1.) }`);
    expect(d.code).toBe(TS_CODES.STRUCT_FIELD);
    expect(d.message).toContain('each slot carries one value');
  });

  it('refuses user IO on a compute entry', () => {
    const d = diagnose(`@compute([64, 1, 1]) export function cs(@location(0) x: f32) {}`);
    expect(d.message).toContain('which has no user IO');
  });

  it('refuses a non-flat @interpolate on an integer varying', () => {
    const d = diagnose(`class VsOut {
  @builtin("position") pos: vec4
  @location(0) @interpolate("perspective") id: u32
}
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), id: u32(1) } }
@fragment export function fs(v: VsOut): vec4 { return vec4(f32(v.id)) }`);
    expect(d.code).toBe(TS_CODES.TYPE_MISMATCH);
    expect(d.message).toContain('so its interpolation is "flat"');
    expect(
      compiled(`interface VsOut {
  pos: builtin<"position">
  id: location<0, u32, { interpolate: ["flat", "either"] }>
}
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), id: u32(1) } }
@fragment export function fs(v: VsOut): vec4 { return vec4(f32(v.id)) }`).wgsl,
    ).toContain('@interpolate(flat, either)');
  });

  it('refuses a duplicate @location that arrives through extends', () => {
    const d = diagnose(`class Base { @location(0) a: vec2 }
class VsOut extends Base {
  @builtin("position") pos: vec4
  @location(0) b: vec2
}
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), a: vec2(0., 0.), b: vec2(0., 0.) }
}
@fragment export function fs(v: VsOut): vec4 { return vec4(v.a, v.b.x, 1.) }`);
    expect(d.code).toBe(TS_CODES.STRUCT_FIELD);
    expect(d.message).toContain('both at location<0, …>');
  });

  it('refuses a @location on a compute entry reached through a struct', () => {
    const d = diagnose(`declare const buf: storage<array<f32>, "read_write">
class CsIn {
  @builtin("global_invocation_id") gid: vec3u
  @location(0) x: f32
}
@compute([64, 1, 1]) export function cs(i: CsIn): void { buf[i.gid.x] = i.x }`);
    expect(d.message).toContain('which has no user IO');
  });

  it('refuses a @blend_src with no pair', () => {
    const d = diagnose(`class Out { @location(0) @blend_src(0) color: vec4 }
@fragment export function fs(): Out { return { color: vec4(1., 1., 1., 1.) } }`);
    expect(d.code).toBe(TS_CODES.STRUCT_FIELD);
    expect(d.message).toContain('a dual-source blend mixes two colours');
  });

  it('refuses a builtin declared with a type WGSL does not give it', () => {
    const d = diagnose(`@vertex export function vs(i: builtin<"vertex_index", f32>): vec4 {
  return vec4(0., 0., 0., 1.)
}`);
    expect(d.code).toBe(TS_CODES.TYPE_MISMATCH);
    expect(d.message).toBe('Builtin "vertex_index" is "u32"; this declares it "f32".');
  });

  it('refuses a mismatched interstage pair, naming both sides', () => {
    const d = diagnose(`class VsOut { @builtin("position") pos: vec4; @location(0) uv: vec2 }
class FsIn { @builtin("position") pos: vec4; @location(0) uv: vec3 }
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) } }
@fragment export function fs(v: FsIn): vec4 { return vec4(v.uv, 1.) }`);
    expect(`${d.code ?? ''} ${d.message}`).toBe(
      'TS8010 @location(0) leaves "vs" as vec2 (VsOut.uv) and enters "fs" as vec3 (FsIn.uv); ' +
        'an interstage slot is one type on both sides.',
    );
  });

  it('compares the EMITTED interpolation, not the spelling', () => {
    for (const [out, into] of [
      ['@interpolate("flat") id: u32', 'id: u32'],
      ['@interpolate("flat", "first") uv: vec2', '@interpolate("flat") uv: vec2'],
      ['@interpolate("perspective", "center") uv: vec2', 'uv: vec2'],
    ] as const) {
      const field = out.includes('u32') ? 'id: u32(1)' : 'uv: vec2(0., 0.)';
      const read = out.includes('u32') ? 'vec4(f32(v.id))' : 'vec4(v.uv, 0., 1.)';
      const c = compiled(`class VsOut { @builtin("position") pos: vec4; @location(0) ${out} }
class FsIn { @builtin("position") pos: vec4; @location(0) ${into} }
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), ${field} } }
@fragment export function fs(v: FsIn): vec4 { return ${read} }`);
      expect(c.wgsl, `${out} / ${into}`).toBeDefined();
    }
  });

  it('refuses an interstage pair that disagrees about interpolation', () => {
    const d = diagnose(`class VsOut {
  @builtin("position") pos: vec4
  @location(0) @interpolate("flat") uv: vec2
}
class FsIn { @builtin("position") pos: vec4; @location(0) uv: vec2 }
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) } }
@fragment export function fs(v: FsIn): vec4 { return vec4(v.uv, 0., 1.) }`);
    expect(d.message).toContain('interpolated one way on both sides');
  });

  it('refuses a fragment reading a slot the vertex does not produce', () => {
    const d = diagnose(`class VsOut { @builtin("position") pos: vec4; @location(0) uv: vec2 }
class FsIn { @builtin("position") pos: vec4; @location(3) uv: vec2 }
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) } }
@fragment export function fs(v: FsIn): vec4 { return vec4(v.uv, 0., 1.) }`);
    expect(d.message).toContain('which "vs" does not produce');
  });
});

describe('the interstage shapes that stay legal', () => {
  it('takes a fragment that reads a SUBSET of the vertex output', () => {
    const c = compiled(`interface VsOut {
  pos: builtin<"position">
  uv: location<0, vec2>
  extra: location<1, vec2>
}
interface FsIn { pos: builtin<"position">; uv: location<0, vec2> }
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.), extra: vec2(1., 1.) }
}
@fragment export function fs(v: FsIn): vec4 { return vec4(v.uv, 0., 1.) }`);
    expect(c.wgsl).toContain('@location(1) extra: vec2<f32>,');
  });
});

describe('one more refusal, about where an attribute belongs', () => {
  it('refuses @interpolate on a @builtin, which carries its own rule', () => {
    const d = diagnose(`class VsOut {
  @builtin("position") @interpolate("flat") pos: vec4
}
@vertex export function vs(): VsOut { return { pos: vec4(0., 0., 0., 1.) } }
@fragment export function fs(v: VsOut): vec4 { return vec4(1.) }`);
    expect(d.message).toContain('The interpolate option belongs on a location<…> field');
  });
});
