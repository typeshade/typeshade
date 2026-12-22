import type { FuncDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';

const isLoweredNumber = (name: string): boolean =>
  name.startsWith('DF64Vec') || name.startsWith('DF64Mat');

// Why: Rule 8.28 hands a struct or a fixed-size array that the callee only reads by pointer. A
// `vec64` or a `mat64` that fp64-lower.ts spells as a struct is no such value: its copy is a
// register move.
export const readsInPlace = (f: FuncDecl, p: FuncDecl['params'][number]): boolean =>
  p.mode === undefined &&
  stageOf(f) === undefined &&
  p.builtin === undefined &&
  p.location === undefined &&
  ((p.type.kind === 'struct' && !isLoweredNumber(p.type.name)) ||
    (p.type.kind === 'array' && p.type.size !== undefined));
