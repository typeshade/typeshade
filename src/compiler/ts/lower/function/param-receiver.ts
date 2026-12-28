import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';

export function defineParamReceiver(scope: LoweringScope, type: ShaderType): void {
  scope.define({ kind: 'param', name: 'this', type, mutable: false, irName: 'self_' });
}
