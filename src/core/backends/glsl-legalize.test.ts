// Why: ANGLE's D3D11 backend miscompiles a GLSL ES 3.00 fragment shader whose struct
// constructor argument calls a function that executes `discard` (X-GIS #1840). Compile and
// link status both report success, and the shader fails at the first draw.

import { describe, it, expect } from 'bun:test';
import { emitGlslModule, emitGlslStages, emitModule } from 'typeshade';
import { vec4fT, f32T } from 'typeshade/core/ir';
import {
  fn,
  module as dslModule,
  ioStruct,
  structDecl,
  builtin,
  location,
  vec4,
} from 'typeshade/core/ir';
import { inline } from 'typeshade/emit-prod';
import { transitivelyDiscardingFns } from './glsl-legalize.js';
import {
  ctorSpans,
  discardingHelper,
  directDiscardModule,
  emitKeepingHelpers,
} from '../testing/glsl-legalize-fixtures.js';

describe('glsl-legalize — direct discarding call as a struct ctor arg (X-GIS #1840 case A)', () => {
  it('hoists the argument into a named local before the return', () => {
    const g = emitGlslModule(directDiscardModule, 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_a(pos.x);');
    expect(g).toContain('color = _dh0;');
  });

  it('leaves NO struct ctor spelling the discarding call inline', () => {
    const g = emitGlslModule(directDiscardModule, 'fragment');
    expect(g).not.toContain('OutA(helper_a(');
    expect(ctorSpans(g, ['OutA']).filter((s) => s.includes('helper_a('))).toEqual([]);
  });

  it('hoists a discarding fn that inline() declines to inline', () => {
    const g = emitGlslModule(directDiscardModule, 'fragment', { plugins: [inline()] });
    expect(g).toContain('helper_a');
    expect(g).toContain('vec4 _dh0 = helper_a(pos.x);');
    expect(ctorSpans(g, ['OutA']).filter((s) => s.includes('helper_a('))).toEqual([]);
  });
});

describe('glsl-legalize — transitively discarding callee', () => {
  const OutB = ioStruct('OutB', { color: location(0, vec4fT) });
  const fDisc = discardingHelper('f_disc');
  const gWrap = fn('g_wrap', { v: f32T }, ({ v }) => fDisc(v));
  const fsB = fn(
    'fs_b',
    { pos: builtin('position', vec4fT) },
    OutB.type,
    ({ pos }) => OutB.construct({ color: gWrap(pos.x) }),
    { stage: 'fragment' },
  );
  const modB = dslModule({ uses: [OutB], funcs: [fDisc, gWrap, fsB] });

  it('the analysis admits the wrapper AND its caller', () => {
    expect([...transitivelyDiscardingFns(modB)].sort()).toEqual(['f_disc', 'fs_b', 'g_wrap']);
  });

  it('hoists the wrapper call out of the ctor', () => {
    const g = emitKeepingHelpers(modB, 'fragment');
    expect(g).toContain('vec4 _dh0 = g_wrap(pos.x);');
    expect(g).toContain('color = _dh0;');
  });

  it('survives the inline() plugin rebuilding the call site', () => {
    const g = emitGlslModule(modB, 'fragment', { plugins: [inline()] });
    expect(g).toContain('vec4 _dh0 = f_disc(pos.x);');
    expect(g).not.toContain('g_wrap');
    expect(ctorSpans(g, ['OutB']).filter((s) => s.includes('f_disc('))).toEqual([]);
  });
});

describe('glsl-legalize — discarding call nested inside the ctor argument', () => {
  const OutC = ioStruct('OutC', { color: location(0, vec4fT) });
  const helperC = discardingHelper('helper_c');
  const fsC = fn(
    'fs_c',
    { pos: builtin('position', vec4fT) },
    OutC.type,
    ({ pos }) => OutC.construct({ color: vec4(helperC(pos.x).x.mul(2), 0, 0, 1) }),
    { stage: 'fragment' },
  );
  const modC = dslModule({ uses: [OutC], funcs: [helperC, fsC] });

  it('hoists the WHOLE argument, leaving the call inside a legal vector ctor', () => {
    const g = emitGlslModule(modC, 'fragment');
    expect(g).toContain('vec4 _dh0 = vec4((helper_c(pos.x).x * 2.0), 0.0, 0.0, 1.0);');
    expect(g).toContain('color = _dh0;');
    expect(ctorSpans(g, ['OutC']).filter((s) => s.includes('helper_c('))).toEqual([]);
  });
});

describe('glsl-legalize — nested struct constructors', () => {
  const InnerD = structDecl('InnerD', { c: vec4fT });
  const OutD = ioStruct('OutD', { color: location(0, vec4fT) });
  const helperD = discardingHelper('helper_d');
  const mkD = fn('mk_d', { v: f32T }, InnerD.type, ({ v }) => InnerD.construct({ c: helperD(v) }));
  const fsD = fn(
    'fs_d',
    { pos: builtin('position', vec4fT) },
    OutD.type,
    ({ pos }) => OutD.construct({ color: InnerD.of(mkD(pos.x)).c }),
    { stage: 'fragment' },
  );
  const modD = dslModule({ uses: [OutD, InnerD], funcs: [helperD, mkD, fsD] });

  it('binds the inner argument and leaves the inner ctor holding a local', () => {
    const g = emitKeepingHelpers(modD, 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_d(v);');
    expect(g).toContain('return InnerD(_dh0);');
  });

  it('leaves NO struct ctor anywhere holding a call to a discarding fn', () => {
    const g = emitGlslModule(modD, 'fragment');
    const offending = ctorSpans(g, ['InnerD', 'OutD']).filter(
      (s) => s.includes('helper_d(') || s.includes('mk_d('),
    );
    expect(offending).toEqual([]);
  });
});

describe('glsl-legalize — multi-field struct ctor', () => {
  const OutG = ioStruct('OutG', { a: location(0, vec4fT), b: location(1, vec4fT) });
  const helperG = discardingHelper('helper_g');
  const fsG = fn(
    'fs_g',
    { pos: builtin('position', vec4fT) },
    OutG.type,
    ({ pos }) => OutG.construct({ a: helperG(pos.x), b: vec4(1, 1, 1, 1) }),
    { stage: 'fragment' },
  );
  const modG = dslModule({ uses: [OutG], funcs: [helperG, fsG] });

  it('hoists ONLY the argument carrying the discarding call', () => {
    const g = emitGlslModule(modG, 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_g(pos.x);');
    expect(g).toContain('a = _dh0;');
    expect(g).toContain('b = vec4(1.0, 1.0, 1.0, 1.0);');
    expect(g).not.toContain('_dh1');
  });
});

describe('glsl-legalize — WGSL emit is byte-untouched', () => {
  it('keeps the inline call in the struct ctor and mints no local', () => {
    const w = emitModule(directDiscardModule);
    expect(w).toContain('return OutA(helper_a(pos.x));');
    expect(w).not.toContain('_dh');
  });
});

describe('glsl-legalize — deterministic across emits and across the stages entry', () => {
  it('emits identical fragment bytes twice, and agrees with emitGlslStages', () => {
    const once = emitGlslModule(directDiscardModule, 'fragment');
    expect(emitGlslModule(directDiscardModule, 'fragment')).toBe(once);
    expect(emitGlslStages(directDiscardModule).fragment).toBe(once);
  });
});
