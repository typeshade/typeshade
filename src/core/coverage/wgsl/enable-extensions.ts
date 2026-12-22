import { gap, refused, type Row, typed } from '../model.js';

export const ENABLE_EXTENSIONS_ROWS: readonly Row[] = [
  {
    table: 'B',
    kind: 'WGSL enable extension',
    name: '`atomic_vec2u_min_max`',
    covers: ['wgsl:enableExtensions:atomic_vec2u_min_max'],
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
    kind: 'WGSL enable extension',
    name: '`clip_distances`',
    covers: ['wgsl:enableExtensions:clip_distances'],
    evidence: 'src/core/backends/wgsl.ts#WGSL_CAP_PROFILE.clipDistances',
    webgpu: typed('src/compiler/ts/builtin-values.test.ts', 'derived; surface §50'),
    webgl2: gap(10, 'WEBGL_clip_cull_distance', 641),
  },
  {
    table: 'B',
    kind: 'WGSL enable extension',
    name: '`dual_source_blending`',
    covers: ['wgsl:enableExtensions:dual_source_blending'],
    evidence: 'docs/use-typeshade-surface.md:6297',
    webgpu: typed('src/compiler/ts/entry-io-attributes.test.ts', 'derived from @blend_src'),
    webgl2: gap(10, 'WEBGL_blend_func_extended', 641),
  },
  {
    table: 'B',
    kind: 'WGSL enable extension',
    name: '`f16`',
    covers: ['wgsl:enableExtensions:f16'],
    evidence:
      'docs/language-design.md:314-318; src/core/backends/capability-reachability.test.ts#"an allowlisted capability that BECAME reachable must lose its entry"',
    note: 'declarable, no value (Rule 4.7)',
    webgpu: refused('Rule 4.7', 'none: nothing an author writes uses f16 (Rule 4.7)'),
    webgl2: refused('Rule 4.7', 'none: nothing an author writes uses f16 (Rule 4.7)'),
  },
  {
    table: 'B',
    kind: 'WGSL enable extension',
    name: '`primitive_index`',
    covers: ['wgsl:enableExtensions:primitive_index'],
    evidence: 'docs/use-typeshade-surface.md:5838',
    webgpu: typed('src/compiler/ts/builtin-values.test.ts', 'derived'),
    webgl2: gap(
      10,
      'not supported yet on the WebGL2 tier: GLSL ES 3.00 has no gl_PrimitiveID, so the writer must give each primitive its index',
      641,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL enable extension',
    name: '`subgroup_size_control`',
    covers: ['wgsl:enableExtensions:subgroup_size_control'],
    evidence: 'src/compiler/ts/builtin-check.ts#WGSL_ATTRIBUTES_ELSEWHERE',
    webgpu: gap(
      12,
      'refused today with no rule number: src/compiler/ts/builtin-check.ts:226-228 (the attribute @subgroup_size is not applied); §14 row, docs/language-design.md:1506; roadmap After 1.0, docs/roadmap.md:306',
      536,
    ),
    webgl2: gap(
      13,
      'not supported yet; on WebGL2 a subgroup is one invocation (Rule 11.21), so the value to give is the one-lane value',
      536,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL enable extension',
    name: '`subgroups`',
    covers: ['wgsl:enableExtensions:subgroups'],
    evidence:
      'docs/use-typeshade-surface.md:5855-5858; src/compiler/ts/enables.ts#extensionTable~"support.directive"|collectEnables~"table.get(name)"; src/core/backends/wgsl.ts#WGSL_CAP_PROFILE.subgroups',
    note: 'change 0117: derived by the 21 subgroup functions and the four built-in values, or spelled as the string directive',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): the capability has an empty GLSL profile row, src/core/backends/glsl.ts',
    ),
  },
];
