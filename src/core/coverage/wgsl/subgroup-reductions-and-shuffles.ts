import { type Row, typed } from '../model.js';

export const SUBGROUP_REDUCTIONS_AND_SHUFFLES_ROWS: readonly Row[] = [
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`subgroupMax`',
    covers: ['wgsl:builtinFunctions:subgroupMax'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupMax\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupMin`',
    covers: ['wgsl:builtinFunctions:subgroupMin'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupMin\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupMul`',
    covers: ['wgsl:builtinFunctions:subgroupMul'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupMul\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupOr`',
    covers: ['wgsl:builtinFunctions:subgroupOr'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupOr\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupShuffle`',
    covers: ['wgsl:builtinFunctions:subgroupShuffle'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupShuffle\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"SUBGROUP_LANE_READS.has(name) && args.length === 2) {"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupShuffleDown`',
    covers: ['wgsl:builtinFunctions:subgroupShuffleDown'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupShuffleDown\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"SUBGROUP_LANE_READS.has(name) && args.length === 2) {"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupShuffleUp`',
    covers: ['wgsl:builtinFunctions:subgroupShuffleUp'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupShuffleUp\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"SUBGROUP_LANE_READS.has(name) && args.length === 2) {"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupShuffleXor`',
    covers: ['wgsl:builtinFunctions:subgroupShuffleXor'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupShuffleXor\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"SUBGROUP_LANE_READS.has(name) && args.length === 2) {"; src/core/passes/required-caps.ts#usesSubgroups',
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
    name: '`subgroupXor`',
    covers: ['wgsl:builtinFunctions:subgroupXor'],
    evidence:
      'src/core/intrinsics.ts#SUBGROUP_INTRINSICS~"\'subgroupXor\'"; src/compiler/ts/lower/subgroups.ts#lowerSubgroupCall~"fn: name"; src/core/passes/required-caps.ts#usesSubgroups',
    note: 'change 0117, surface §77: the call derives `enable subgroups;` and the host feature',
    webgpu: typed('src/compiler/ts/subgroups.test.ts'),
    webgl2: typed(
      'src/compiler/ts/subgroups.test.ts',
      'one invocation (Rule 11.21): lowered by src/core/passes/subgroups-one-lane.ts',
    ),
  },
];
