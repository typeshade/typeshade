// Implements: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../../core/ir/types.js';
import { optionalInner } from '../optional.js';
import { isFunctionValue } from './registry.js';

export function wantedFunctionType(contextual: ShaderType | undefined): ShaderType | undefined {
  const inner = optionalInner(contextual);
  return inner !== undefined && isFunctionValue(inner) ? inner : contextual;
}
