import { gap, type Row, typed } from '../model.js';

export const ATOMIC_FUNCTIONS_ROWS: readonly Row[] = [
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicAdd`',
    covers: ['wgsl:builtinFunctions:atomicAdd'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicAdd; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/atomics.test.ts'),
    webgl2: typed('src/core/passes/gl-compute.test.ts', 'compute entry only, change 0054'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicAnd`',
    covers: ['wgsl:builtinFunctions:atomicAnd'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/host-kernel.test.ts'),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WebGL2 test or gate case calls atomicAnd; roadmap 4, docs/roadmap.md:180; compute entry only, change 0054',
      645,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicCompareExchangeWeak`',
    covers: ['wgsl:builtinFunctions:atomicCompareExchangeWeak'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicExchange; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/atomics.test.ts'),
    webgl2: typed('scripts/gpu-differential.ts', 'compute entry only, change 0054'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicExchange`',
    covers: ['wgsl:builtinFunctions:atomicExchange'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicStore; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no test emits a WGSL module with atomicExchange; roadmap 4, docs/roadmap.md:180',
      645,
    ),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WebGL2 test or gate case calls atomicExchange; roadmap 4, docs/roadmap.md:180; compute entry only, change 0054',
      645,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicLoad`',
    covers: ['wgsl:builtinFunctions:atomicLoad'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicLoad; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/atomics.test.ts'),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WebGL2 test or gate case calls atomicLoad; roadmap 4, docs/roadmap.md:180; compute entry only, change 0054',
      645,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicMax`',
    covers: ['wgsl:builtinFunctions:atomicMax'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/atomics.test.ts'),
    webgl2: typed('scripts/gpu-differential.ts', 'compute entry only, change 0054'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicMin`',
    covers: ['wgsl:builtinFunctions:atomicMin'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicMin; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WGSL assertion or Tint run reaches atomicMin; roadmap 4, docs/roadmap.md:180',
      645,
    ),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WebGL2 test or gate case calls atomicMin; roadmap 4, docs/roadmap.md:180; compute entry only, change 0054',
      645,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicOr`',
    covers: ['wgsl:builtinFunctions:atomicOr'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/host-kernel.test.ts'),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WebGL2 test or gate case calls atomicOr; roadmap 4, docs/roadmap.md:180; compute entry only, change 0054',
      645,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicStore`',
    covers: ['wgsl:builtinFunctions:atomicStore'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicStore; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/atomics.test.ts'),
    webgl2: typed('scripts/gpu-differential.ts', 'compute entry only, change 0054'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicStoreMax`',
    covers: ['wgsl:builtinFunctions:atomicStoreMax'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'a WGSL name of the `atomic_vec2u_min_max` language extension (spec section atomic-store-max, over `atomic<vec2<u32>>`); `core.def` also carries a `u64` overload of the name, which the overlay refuses as an absent type',
    webgpu: gap(9, 'atomic_vec2u_min_max; roadmap After 1.0; no proposal names it', 640),
    webgl2: gap(
      9,
      'atomic_vec2u_min_max; no pass-program form for a vector atomic yet (Rule 11.8); roadmap After 1.0; no proposal names it',
      640,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicStoreMin`',
    covers: ['wgsl:builtinFunctions:atomicStoreMin'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'a WGSL name of the `atomic_vec2u_min_max` language extension (spec section atomic-store-min, over `atomic<vec2<u32>>`); `core.def` also carries a `u64` overload of the name, which the overlay refuses as an absent type',
    webgpu: gap(9, 'atomic_vec2u_min_max; roadmap After 1.0; no proposal names it', 640),
    webgl2: gap(
      9,
      'atomic_vec2u_min_max; no pass-program form for a vector atomic yet (Rule 11.8); roadmap After 1.0; no proposal names it',
      640,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicSub`',
    covers: ['wgsl:builtinFunctions:atomicSub'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicSub; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/atomics.test.ts'),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WebGL2 test or gate case calls atomicSub; roadmap 4, docs/roadmap.md:180; compute entry only, change 0054',
      645,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atomicXor`',
    covers: ['wgsl:builtinFunctions:atomicXor'],
    evidence:
      'src/core/intrinsics.ts#ATOMIC_INTRINSICS.atomicLoad; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/atomics.test.ts'),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no WebGL2 test or gate case calls atomicXor; roadmap 4, docs/roadmap.md:180; compute entry only, change 0054',
      645,
    ),
  },
];
