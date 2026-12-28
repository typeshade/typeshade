// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).

import type { Expression, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import { peekingReads } from '../abstract-const.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export interface Peeked {
  readonly type: ShaderType;
}

export const peeking = <R>(scope: LoweringScope, look: (unsaid: TsCompilerDiagnostic[]) => R): R =>
  peekingReads(() => scope.withoutTrace(() => look([])));

export const peek = (
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  contextual?: ShaderType,
): Peeked | undefined =>
  peeking(scope, (unsaid) => scope.lower.expression(node, sourceFile, scope, unsaid, contextual));
