// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import type ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { liftWritten } from '../lower/function-args.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';
import { functionValueSignature } from './registry.js';

export function lowerWrittenFunctionValue(
  node: ts.ArrowFunction | ts.FunctionExpression,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const signature = functionValueSignature(contextual);
  if (signature === undefined) return undefined;
  const shape = { ...signature, text: authorTypeText(contextual!) };
  const lifted = liftWritten(node, shape, 'value', scope, sourceFile, diagnostics);
  if (lifted === undefined || !functionValueEligible(lifted)) return undefined;
  return lowerFunctionValue(lifted, node, sourceFile, scope, diagnostics);
}
