import { andGap, gap, na, refused, type Row, typed } from '../model.js';

export const LANGUAGE_EXTENSIONS_ROWS: readonly Row[] = [
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`atomic_vec2u_min_max`',
    covers: ['wgsl:languageExtensions:atomic_vec2u_min_max'],
    evidence: 'src/core/backends/wgsl.ts#WGSL_CAP_PROFILE.atomicVec2uMinMax',
    webgpu: typed(
      'src/runtime/atomic-vec2u-fallback.test.ts',
      'derived from atomic<vec2u>; surface §50; change 0194; a device without the feature runs the fallback form, with #2338, #2339, #2345 and #2346 not supported yet',
    ),
    webgl2: typed(
      'src/core/gl-compute-atomic-vec2u.test.ts',
      'derived from atomic<vec2u>; surface §50; change 0194; the pass program runs it in a compute entry, and the fragment stage is not supported yet (#2338)',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`buffer_view`',
    covers: ['wgsl:languageExtensions:buffer_view'],
    evidence:
      'src/core/builtins/overlay.ts#NOT_WGSL.bufferArrayView|NOT_WGSL.bufferLength|NOT_WGSL.bufferView',
    webgpu: gap(9, 'the overlay marks the bufferView builtins not WGSL', 162),
    webgl2: gap(9, 'not supported yet on any tier; the WebGPU row is the open work', 162),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`fragment_depth`',
    covers: ['wgsl:languageExtensions:fragment_depth'],
    evidence: 'src/core/spec-conformance/fixtures/wgsl-names.json:701',
    webgpu: gap(
      14,
      'no TypeShade source or document names the extension; whether it is the conservative-depth mode of frag_depth (refused at docs/use-typeshade-surface.md:5892-5893) is not established; it may be the WGSL counterpart of webgl:EXT_conservative_depth (table D); this is not measured',
      644,
    ),
    webgl2: gap(
      14,
      'no TypeShade source or document names the extension; whether it is the conservative-depth mode of frag_depth (refused at docs/use-typeshade-surface.md:5892-5893) is not established; it may be the WGSL counterpart of webgl:EXT_conservative_depth (table D); this is not measured',
      644,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`immediate_address_space`',
    covers: ['wgsl:languageExtensions:immediate_address_space'],
    evidence: 'docs/use-typeshade-surface.md:5910-5912',
    webgpu: gap(7, 'var<immediate> has no spelling (docs/use-typeshade-surface.md:5910-5912)', 536),
    webgl2: na('WebGL2 has no immediate address space'),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`linear_indexing`',
    covers: ['wgsl:languageExtensions:linear_indexing'],
    evidence:
      'docs/use-typeshade-surface.md:5888; src/core/sot.ts#WgslBuiltinName; src/core/spec-conformance/fixtures/glsl-es300-names.json:105-128',
    webgpu: gap(
      12,
      "refused today with no rule number: surface §50; the value is not in Tint's builtin vocabulary",
      643,
    ),
    webgl2: na(
      'surface §50 refuses the value on every tier (Tint does not accept it); a compute entry computes a linear index itself (Rule 11.8)',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`packed_4x8_integer_dot_product`',
    covers: ['wgsl:languageExtensions:packed_4x8_integer_dot_product'],
    evidence: 'src/core/passes/required-caps.ts#requiredLanguageFeatures',
    webgpu: typed('src/compiler/ts/packed-4x8.test.ts', 'reported, not directed'),
    webgl2: gap(
      10,
      'the packed 4x8 family; see dot4U8Packed; roadmap 8b, docs/roadmap.md:186',
      641,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`pointer_composite_access`',
    covers: ['wgsl:languageExtensions:pointer_composite_access'],
    evidence: 'docs/language-design.md:678; docs/language-design.md:918-934',
    webgpu: refused(
      'Rule 8.8',
      'none: TypeShade has no pointer values; a reference parameter is Rule 8.25',
    ),
    webgl2: na('TypeShade has no pointer values (Rule 8.8); a reference parameter is Rule 8.25'),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`readonly_and_readwrite_storage_textures`',
    covers: ['wgsl:languageExtensions:readonly_and_readwrite_storage_textures'],
    evidence:
      'src/core/passes/required-caps.ts#requiredLanguageFeatures; src/core/passes/gl-compute.ts#storageTexturesAsRoots; docs/language-design.md:1153',
    webgpu: andGap(
      typed('src/compiler/ts/storage-textures.test.ts', 'requires emitted'),
      6,
      'read_write beyond r32uint, r32sint and r32float is refused (TS8002); §14 row, docs/language-design.md:1504; roadmap 13b, docs/roadmap.md:228',
      162,
    ),
    webgl2: andGap(
      typed(
        'src/core/passes/gl-compute.test.ts',
        'compute entry only; Rule 10.5 (docs/language-design.md:1153) lifts the deferral for the storage texture (#136) in a compute entry on WebGL2; changes/0054-webgl2-compute.md:171 states the same lift',
      ),
      6,
      'read_write beyond r32uint, r32sint and r32float is refused (TS8002); §14 row, docs/language-design.md:1504; roadmap 13b, docs/roadmap.md:228',
      162,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`subgroup_id`',
    covers: ['wgsl:languageExtensions:subgroup_id'],
    evidence: 'src/compiler/ts/builtin-check.ts#BUILTIN_STAGE_RULES.subgroup_id',
    note: 'change 0117: the built-in values `subgroup_id` and `num_subgroups` on a compute entry',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): the local invocation index and the workgroup size',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`subgroup_uniformity`',
    covers: ['wgsl:languageExtensions:subgroup_uniformity'],
    evidence: 'src/core/passes/uniformity.ts#walkFunction~"SUBGROUP_INTRINSICS.has"',
    note: 'change 0117: the §54 walk refuses a subgroup call under a value the invocations do not share',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'the same refusal; a subgroup of one invocation has no divergence left to refuse (Rule 11.21)',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`swizzle_assignment`',
    covers: ['wgsl:languageExtensions:swizzle_assignment'],
    evidence:
      'src/compiler/ts/lower/statement.ts (splitSwizzleWrite); changes/0106-swizzle-assignment.md',
    note: 'v.xy = … and v.xy op= … lower to a let and one write per component (change 0106), so the extension is not required',
    webgpu: typed('src/compiler/ts/swizzle-assign.test.ts'),
    webgl2: typed('src/compiler/ts/swizzle-assign.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`texture_and_sampler_let`',
    covers: ['wgsl:languageExtensions:texture_and_sampler_let'],
    evidence: 'docs/language-design.md:1239',
    webgpu: typed('journeys/textures', 'a const of a texture, Rule 11.10'),
    webgl2: typed('src/core/passes/texture-pairs.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`texture_formats_tier1`',
    covers: ['wgsl:languageExtensions:texture_formats_tier1'],
    evidence:
      'src/core/ir/types.ts#ALL_STORAGE_TEXTURE_FORMATS|StorageTextureAccess; docs/use-typeshade-surface.md:5377-5382',
    webgpu: gap(
      6,
      'tier-1 storage formats beyond the 17 of ALL_STORAGE_TEXTURE_FORMATS are refused (TS8002 for r8unorm, rg8unorm, rgb10a2unorm, rg16float); roadmap 13b, docs/roadmap.md:228, lists them in a shipped row',
      637,
    ),
    webgl2: gap(
      6,
      'tier-1 storage formats beyond the 17 of ALL_STORAGE_TEXTURE_FORMATS are refused (TS8002 for r8unorm, rg8unorm, rgb10a2unorm, rg16float); roadmap 13b, docs/roadmap.md:228, lists them in a shipped row',
      637,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`uniform_buffer_standard_layout`',
    covers: ['wgsl:languageExtensions:uniform_buffer_standard_layout'],
    evidence:
      'docs/use-typeshade-surface.md:5894-5899; docs/use-typeshade-surface.md:5943-5945; src/core/backends/glsl/assembly.ts#emitGlslUbo~"layout(std140) uniform"',
    webgpu: gap(
      12,
      'refused today with no rule number: surface §50 and §51; the array is padded instead (Rule 6.8 agrees); no rule names the extension',
      643,
    ),
    webgl2: na(
      'a WGSL layout extension; the WebGL2 writer gives each uniform block the std140 layout the host computes (Rule 6.8)',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL language extension',
    name: '`unrestricted_pointer_parameters`',
    covers: ['wgsl:languageExtensions:unrestricted_pointer_parameters'],
    evidence:
      'docs/language-design.md:918-934; src/core/passes/required-caps.ts#LanguageFeature|requiredLanguageFeatures',
    note: 'Used by Rule 8.25 for a storage or workgroup place. reflect() does not report it. Measured 2026-10-12 on Chromium headless shell 1194 (Tint): a storage or workgroup pointer parameter compiles with and without `requires unrestricted_pointer_parameters;`.',
    webgpu: typed('src/compiler/ts/reference-parameters.test.ts'),
    webgl2: na('Rule 8.25 gives an inout parameter, and Rule 8.8 gives no pointer values'),
  },
];
