import { describe, it, expect } from 'bun:test';
import { emitGlslModule } from 'typeshade';
import { keepHelpers } from '../testing/keep-helpers.js';
import {
  vec4fT,
  vec2fT,
  f32T,
  f64T,
  fn,
  module as dslModule,
  vec2,
  vec4,
  fract,
  toF32,
  toF64,
  ioStruct,
  builtin,
  location,
  uniformStruct,
} from 'typeshade/core/ir';

describe('glsl-es300 — per-stage emit scope (stage reachability)', () => {
  const U = uniformStruct(
    'ScopeU',
    { group: 0, binding: 0, as: 'su' },
    {
      origin: f64T,
      span: f32T,
    },
  );
  const SvOut = ioStruct('ScopeVsOut', {
    pos: builtin('position', vec4fT),
    uv: location(0, vec2fT),
  });
  const vsScope = fn(
    'vs_scope',
    {},
    () => SvOut.construct({ pos: vec4(0.0, 0.0, 0.0, 1.0), uv: vec2(0.0, 0.0) }),
    { stage: 'vertex' },
  );
  const fsScope = fn(
    'fs_scope',
    { vo: SvOut },
    (p) => {
      const v = toF32(fract(U.field.origin.add(toF64(p.vo.uv.x.mul(U.field.span)))));
      return vec4(v, v, v, 1.0);
    },
    { stage: 'fragment', retAttr: '@location(0)' },
  );
  const scopeMod = dslModule({ funcs: [vsScope, fsScope], uses: [U, SvOut] });

  it('vertex GLSL carries NO fragment-only machinery (df64 helpers, _fp64 guard, UBO)', () => {
    const vs = emitGlslModule(scopeMod, 'vertex');
    expect(vs).not.toContain('df64_');
    expect(vs).not.toContain('_fp64');
    expect(vs).not.toContain('ScopeU');
  });

  it('fragment GLSL still carries the df64 helpers, the _fp64 guard, and the UBO', () => {
    const fs = emitGlslModule(scopeMod, 'fragment');
    expect(fs).toContain('df64_add(');
    expect(fs).toContain('uniform highp sampler2D _fp64;');
    expect(fs).toMatch(
      /struct ScopeU \{[\s\S]*layout\(std140\) uniform su_block_ \{\s*ScopeU su;\s*\};/,
    );
  });

  it('a helper reached by BOTH stages stays in both; a fragment-only helper stays out of vertex', () => {
    const half = fn('scope_half', { x: f32T }, (p) => p.x.mul(0.5));
    const fragOnly = fn('scope_frag_only', { x: f32T }, (p) => p.x.add(1.0));
    const vs = fn(
      'vs_shared',
      {},
      () => SvOut.construct({ pos: vec4(0.0, 0.0, 0.0, 1.0), uv: vec2(half(1.0), 0.0) }),
      { stage: 'vertex' },
    );
    const fs = fn(
      'fs_shared',
      { vo: SvOut },
      (p) => vec4(half(p.vo.uv.x), fragOnly(p.vo.uv.y), 0.0, 1.0),
      { stage: 'fragment', retAttr: '@location(0)' },
    );
    const m = dslModule({ funcs: [vs, fs], uses: [SvOut] });
    const vsG = keepHelpers(emitGlslModule)(m, 'vertex');
    const fsG = keepHelpers(emitGlslModule)(m, 'fragment');
    expect(vsG).toContain('scope_half');
    expect(vsG).not.toContain('scope_frag_only');
    expect(fsG).toContain('scope_half');
    expect(fsG).toContain('scope_frag_only');
  });
});
