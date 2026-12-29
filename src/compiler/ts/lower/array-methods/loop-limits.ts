import type { FuncDecl } from '../../../../core/ir/nodes.js';

export const I32_MAX = 2147483647;

export const KERNEL_LOOPS = new WeakSet<FuncDecl>();

export const STOPS_EARLY = new WeakSet<FuncDecl>();
