import type { FuncDecl } from '../ir/nodes.js';
import { isHandle } from './gl-compute/textures.js';
import { isRuntimeArray } from './kernel-lower-ir/walk.js';

export const namesCallerMemory = ({ type, mode }: FuncDecl['params'][number]): boolean =>
  mode === 'inout' ||
  isHandle(type) ||
  isRuntimeArray(type) ||
  type.kind === 'collection' ||
  type.kind === 'atomic';
