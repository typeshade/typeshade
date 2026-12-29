import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { DERIVATIVE_INTRINSICS, SUBGROUP_INTRINSICS } from '../../../core/intrinsics.js';
import { isWorkgroupUniformCall } from '../../../core/passes/uniformity/workgroup-uniform-call.js';
import { holdsCallThat, type Holds } from './reached.js';

export const isCollectiveCall = (fn: string): boolean =>
  DERIVATIVE_INTRINSICS.has(fn) || SUBGROUP_INTRINSICS.has(fn) || isWorkgroupUniformCall(fn);

export const collectiveIn = (m: ModuleDecl): Holds =>
  holdsCallThat(m, (call) => isCollectiveCall(call.fn));
