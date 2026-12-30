import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { Method } from './loop-function.js';

export const I32_MAX = 2147483647;

export const KERNEL_LOOPS = new WeakMap<FuncDecl, string>();

export const STOPS_EARLY = new WeakMap<FuncDecl, Method>();
