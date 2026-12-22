import type { Expression, SourceFile } from 'typescript/ast';
import {
  isIdentifier,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { unwrapParens } from './roots.js';

export function entryResultStruct(
  expression: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): ShaderType | null | undefined {
  if (scope.inferredReturn() === undefined || scope.currentStage() === undefined) return undefined;
  const literal = unwrapParens(expression);
  if (!isObjectLiteralExpression(literal)) return undefined;
  const names: string[] = [];
  for (const p of literal.properties) {
    if ((isPropertyAssignment(p) || isShorthandPropertyAssignment(p)) && isIdentifier(p.name)) {
      names.push(p.name.text);
    } else return undefined;
  }
  const found = scope.entryResultMatches(names);
  if (found.length === 1) return { kind: 'struct', name: found[0]!.name };
  const which =
    found.length === 0
      ? 'no struct an entry can return'
      : `${found.map((f) => `"${authorTypeText({ kind: 'struct', name: f.name })}"`).join(' and ')} alike`;
  pushDiag(
    diagnostics,
    sourceFile,
    literal,
    `Object literal { ${[...new Set(names)].join(', ')} } matches ${which}, so the entry's result ` +
      `is not known: write the return type.`,
    TS_CODES.UNKNOWN_NAME,
  );
  return null;
}
