import { gap, type Row, typed } from '../model.js';

export const STORAGE_BARRIER_AND_SUBGROUP_ARITHMETIC_ROWS: readonly Row[] = [
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`storageBarrier`',
    covers: ['wgsl:builtinFunctions:storageBarrier'],
    evidence:
      'src/core/intrinsics.ts#INTRINSICS.storageBarrier; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/barriers.test.ts'),
    webgl2: gap(
      15,
      'also: typed in code; no test reads it on this target (Rule 11.18): no test runs a WebGL2 program that calls storageBarrier; roadmap 5, docs/roadmap.md:181; compute entry only, change 0054',
      645,
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupAdd`',
    covers: ['wgsl:builtinFunctions:subgroupAdd'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupAdd\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      "one invocation (Rule 11.21): the fold is the lane's own value and a scan its identity, lowered by src/core/passes/subgroups-one-lane.ts; a float fold is an `order` row of the determinism report",
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupAll`',
    covers: ['wgsl:builtinFunctions:subgroupAll'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupAll\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): lowered by src/core/passes/subgroups-one-lane.ts',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupAnd`',
    covers: ['wgsl:builtinFunctions:subgroupAnd'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupAnd\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): lowered by src/core/passes/subgroups-one-lane.ts',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupAny`',
    covers: ['wgsl:builtinFunctions:subgroupAny'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupAny\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): lowered by src/core/passes/subgroups-one-lane.ts',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupBallot`',
    covers: ['wgsl:builtinFunctions:subgroupBallot'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupBallot\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): lowered by src/core/passes/subgroups-one-lane.ts',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupBroadcast`',
    covers: ['wgsl:builtinFunctions:subgroupBroadcast'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupBroadcast\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"SUBGROUP_LANE_READS.has(name) && args.length === 2) {"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      "one invocation (Rule 11.21): the lane's own value whichever lane the call names, lowered by src/core/passes/subgroups-one-lane.ts; a float read of a lane other than 0 is a `target` row of the determinism report",
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupBroadcastFirst`',
    covers: ['wgsl:builtinFunctions:subgroupBroadcastFirst'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupBroadcastFirst\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      "one invocation (Rule 11.21): the lane's own value whichever lane the call names, lowered by src/core/passes/subgroups-one-lane.ts; a float read of a lane other than 0 is a `target` row of the determinism report",
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupElect`',
    covers: ['wgsl:builtinFunctions:subgroupElect'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupElect\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): lowered by src/core/passes/subgroups-one-lane.ts',
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupExclusiveAdd`',
    covers: ['wgsl:builtinFunctions:subgroupExclusiveAdd'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupExclusiveAdd\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      "one invocation (Rule 11.21): the fold is the lane's own value and a scan its identity, lowered by src/core/passes/subgroups-one-lane.ts; a float fold is an `order` row of the determinism report",
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupExclusiveMul`',
    covers: ['wgsl:builtinFunctions:subgroupExclusiveMul'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupExclusiveMul\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      "one invocation (Rule 11.21): the fold is the lane's own value and a scan its identity, lowered by src/core/passes/subgroups-one-lane.ts; a float fold is an `order` row of the determinism report",
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupInclusiveAdd`',
    covers: ['wgsl:builtinFunctions:subgroupInclusiveAdd'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupInclusiveAdd\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      "one invocation (Rule 11.21): the fold is the lane's own value and a scan its identity, lowered by src/core/passes/subgroups-one-lane.ts; a float fold is an `order` row of the determinism report",
    ),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupInclusiveMul`',
    covers: ['wgsl:builtinFunctions:subgroupInclusiveMul'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupInclusiveMul\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      "one invocation (Rule 11.21): the fold is the lane's own value and a scan its identity, lowered by src/core/passes/subgroups-one-lane.ts; a float fold is an `order` row of the determinism report",
    ),
  },
];
