import type { DocTexts } from '../../types.js';

export const SUBGROUP_TEXTS: DocTexts = {
  subgroupAdd:
    "Returns the sum of `value` over the lanes of the subgroup, in every active lane. A float sum's order is the device's. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupMul:
    "Returns the product of `value` over the lanes of the subgroup, in every active lane. A float product's order is the device's. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupMin:
    "Returns the least `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupMax:
    "Returns the greatest `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupAnd:
    "Returns the bitwise AND of `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupOr:
    "Returns the bitwise OR of `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupXor:
    "Returns the bitwise XOR of `value` over the lanes of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupExclusiveAdd:
    "Returns the sum of `value` over the lanes before this one in the subgroup, 0 in the first lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupInclusiveAdd:
    "Returns the sum of `value` over the lanes up to and including this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupExclusiveMul:
    "Returns the product of `value` over the lanes before this one in the subgroup, 1 in the first lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupInclusiveMul:
    "Returns the product of `value` over the lanes up to and including this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupAll:
    "Returns true when `e` is true in every lane of the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupAny:
    "Returns true when `e` is true in any lane of the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupBallot:
    "Returns a `vec4u` bitmask with one bit per lane of the subgroup, set where `pred` is true. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupElect:
    "Returns true in the lowest active lane of the subgroup and false in every other. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupBroadcast:
    "Returns `value` from the lane `sourceLaneIndex` of the subgroup, in every active lane; `sourceLaneIndex` must be an integer literal written in the call. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupBroadcastFirst:
    "Returns `value` from the lowest active lane of the subgroup, in every active lane. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffle:
    "Returns `value` from the lane `sourceLaneIndex` of the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffleDown:
    "Returns `value` from the lane `delta` above this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffleUp:
    "Returns `value` from the lane `delta` below this one in the subgroup. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
  subgroupShuffleXor:
    "Returns `value` from the lane whose index is this lane's index XOR `mask`. On the CPU oracle and on WebGL2 a subgroup is one invocation (Rule 11.21), so it gives the lane's own value.",
};
