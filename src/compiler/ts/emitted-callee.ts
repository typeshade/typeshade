import type { FuncDecl } from '../../core/ir/nodes.js';
import type { LoweringScope } from './context.js';

export function emittedCallee(scope: LoweringScope, emittedName: string): FuncDecl | undefined {
  return scope.calleeTable().get(emittedName);
}
