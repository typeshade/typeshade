import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { SELF } from '../../receiver-name.js';

export function defineParamReceiver(scope: LoweringScope, type: ShaderType): void {
  scope.define({ kind: 'param', name: 'this', type, mutable: false, irName: SELF });
}
