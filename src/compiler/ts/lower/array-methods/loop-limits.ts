import type { FuncDecl } from '../../../../core/ir/nodes.js';

export const I32_MAX = 2147483647;

// Implements: Rule 8.22
export const KERNEL_LOOPS = new WeakSet<FuncDecl>();
