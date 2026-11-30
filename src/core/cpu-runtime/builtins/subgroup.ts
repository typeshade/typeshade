import { type Builtin, isArr } from '../values.js';

export const subgroupBuiltins: Record<string, Builtin> = {
  // Why: the oracle runs this read without its two barriers, so a value another invocation is
  // still writing differs from a device's.
  workgroupUniformLoad: (x) => x,
  subgroupAdd: (x) => x,
  subgroupMul: (x) => x,
  subgroupMin: (x) => x,
  subgroupMax: (x) => x,
  subgroupAnd: (x) => x,
  subgroupOr: (x) => x,
  subgroupXor: (x) => x,
  subgroupInclusiveAdd: (x) => x,
  subgroupInclusiveMul: (x) => x,
  subgroupExclusiveAdd: (x) => (isArr(x) ? (x as number[]).map(() => 0) : 0),
  subgroupExclusiveMul: (x) => (isArr(x) ? (x as number[]).map(() => 1) : 1),
  subgroupAll: (p) => p,
  subgroupAny: (p) => p,
  subgroupBallot: (p) => [p ? 1 : 0, 0, 0, 0],
  subgroupElect: () => true,
  subgroupBroadcast: (x) => x,
  subgroupBroadcastFirst: (x) => x,
  subgroupShuffle: (x) => x,
  subgroupShuffleDown: (x) => x,
  subgroupShuffleUp: (x) => x,
  subgroupShuffleXor: (x) => x,
};
