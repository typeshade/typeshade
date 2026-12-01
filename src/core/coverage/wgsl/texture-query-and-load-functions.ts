import { andGap, gap, refused, type Row, typed } from '../model.js';

export const TEXTURE_QUERY_AND_LOAD_FUNCTIONS_ROWS: readonly Row[] = [
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`tan`',
    covers: ['wgsl:builtinFunctions:tan'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'tan\'"; src/core/builtins/overlay.ts#MATH~"\'tan\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`tanh`',
    covers: ['wgsl:builtinFunctions:tanh'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'tanh\'"; src/core/builtins/overlay.ts#MATH~"\'tanh\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureBarrier`',
    covers: ['wgsl:builtinFunctions:textureBarrier'],
    evidence:
      'src/core/intrinsics.ts#INTRINSICS.textureBarrier; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/barriers.test.ts'),
    webgl2: typed('scripts/gpu-differential.ts', 'compute entry only, change 0054'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureDimensions`',
    covers: ['wgsl:builtinFunctions:textureDimensions'],
    evidence: 'src/core/intrinsics.ts#INTRINSICS.textureSampleCompare',
    note: 'INTRINSICS row with a GLSL spelling; a mip level argument on WebGL2 is textureSize(lod)',
    webgpu: typed('src/compiler/ts/texture-dims.test.ts'),
    webgl2: typed('src/compiler/ts/texture-dims.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureGather`',
    covers: ['wgsl:builtinFunctions:textureGather'],
    evidence:
      'src/core/intrinsics.ts#TEXTURE_GATHER_IDS; src/core/intrinsics.ts#gatherSpellings; src/core/backends/wgsl.ts#WGSL_CAP_PROFILE.textureGather; docs/language-design.md:1151; src/core/spec-conformance/coredef-texture-overloads.test.ts:263',
    note: 'capability with no GLSL row',
    webgpu: andGap(
      typed('src/compiler/ts/texture-wgsl-only.test.ts'),
      9,
      'the offset overloads are refused (TS8019); roadmap 13c, docs/roadmap.md:229',
      162,
    ),
    webgl2: refused('Rule 10.5', 'none: no WebGL2 lowering yet', '#134; the family #130 to #139'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureGatherCompare`',
    covers: ['wgsl:builtinFunctions:textureGatherCompare'],
    evidence:
      'src/core/intrinsics.ts#TEXTURE_GATHER_IDS; src/core/intrinsics.ts#gatherSpellings; src/core/backends/wgsl.ts#WGSL_CAP_PROFILE.textureGather; docs/language-design.md:1151; src/core/spec-conformance/coredef-texture-overloads.test.ts:263',
    note: 'capability with no GLSL row',
    webgpu: andGap(
      typed('src/compiler/ts/texture-wgsl-only.test.ts'),
      9,
      'the offset overloads are refused (TS8019); roadmap 13c, docs/roadmap.md:229',
      162,
    ),
    webgl2: refused('Rule 10.5', 'none: no WebGL2 lowering yet', '#134; the family #130 to #139'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureLoad`',
    covers: ['wgsl:builtinFunctions:textureLoad'],
    evidence:
      'src/core/intrinsics.ts#INTRINSICS.textureLoad; src/core/spec-conformance/coredef-texture-overloads.test.ts:271; docs/use-typeshade-surface.md:4311-4318',
    note: 'INTRINSICS row with a GLSL spelling; also: multisampled and 1d forms refused on WebGL2 (Rule 10.5)',
    webgpu: andGap(
      typed('src/compiler/ts/texture-dims.test.ts'),
      9,
      'a plain read of a depth texture is refused on both targets (TS8099), stricter than WGSL; docs/use-typeshade-surface.md:4311-4318',
      133,
    ),
    webgl2: andGap(
      typed('src/compiler/ts/texture-dims.test.ts'),
      9,
      'a plain read of a depth texture is refused on both targets (TS8099), stricter than WGSL; docs/use-typeshade-surface.md:4311-4318',
      133,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureNumLayers`',
    covers: ['wgsl:builtinFunctions:textureNumLayers'],
    evidence: 'src/core/intrinsics.ts#INTRINSICS.textureDimensions',
    note: 'INTRINSICS row with a GLSL spelling',
    webgpu: typed('src/core/backends/glsl.test.ts'),
    webgl2: typed('src/core/backends/glsl.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureNumLevels`',
    covers: ['wgsl:builtinFunctions:textureNumLevels'],
    evidence:
      'src/core/spec-conformance/coredef-texture-overloads.test.ts:264; src/compiler/ts/codes.ts#TS_CODES.UNKNOWN_FN',
    webgpu: gap(
      9,
      'not spelled: the front end raises TS8004 (UNKNOWN_FN); roadmap 13c, docs/roadmap.md:229',
      162,
    ),
    webgl2: gap(
      9,
      'textureQueryLevels is ES 3.20; a uniform carries the count; roadmap 13c, docs/roadmap.md:229',
      162,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`textureNumSamples`',
    covers: ['wgsl:builtinFunctions:textureNumSamples'],
    evidence: 'src/core/intrinsics.ts#INTRINSICS.textureNumSamples; docs/language-design.md:1151',
    note: 'capability with no GLSL row',
    webgpu: typed('src/compiler/ts/msaa-load.test.ts'),
    webgl2: refused('Rule 10.5', 'none: no WebGL2 lowering yet', '#132; the family #130 to #139'),
  },
];
