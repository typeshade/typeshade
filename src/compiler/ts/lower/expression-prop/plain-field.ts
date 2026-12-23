import type { Expression, Node, ObjectLiteralExpression, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isIdentifier,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { misfitSentence, nestedListSentence, type Read } from '../../link/plain/sentences.js';
import { reportIntLitRange, retargetIntLitCtx } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { placedReadOf } from '../../written-context.js';
import { lowerIntoPlace } from '../counter-reading.js';
import { pushDiag } from '../push-diag.js';

export function placedObjectOf(
  node: ObjectLiteralExpression,
  sourceFile: SourceFile,
): Read | undefined {
  const fields: string[] = [];
  let at: Node = node;
  while (isPropertyAssignment(at.parent) && isIdentifier(at.parent.name)) {
    fields.unshift(at.parent.name.text);
    at = at.parent.parent;
  }
  const declared = at.parent;
  if (!isVariableDeclaration(declared) || !isIdentifier(declared.name)) return undefined;
  const read = placedReadOf(sourceFile, declared.name.text);
  return read && { file: read.file, shown: [read.shown, ...fields].join('.') };
}

function written(value: Expression, sourceFile: SourceFile): string {
  if (isObjectLiteralExpression(value)) return 'an object';
  if (!isArrayLiteralExpression(value)) return value.getText(sourceFile);
  return `a list of ${String(value.elements.length)} values`;
}

export function lowerFieldValue(
  value: Expression,
  hint: ShaderType | undefined,
  object: Read | undefined,
  field: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const struct = isObjectLiteralExpression(value) && hint?.kind === 'struct';
  if (object === undefined || hint === undefined || struct) {
    return lowerIntoPlace(value, hint, sourceFile, scope, diagnostics);
  }
  const found: TsCompilerDiagnostic[] = [];
  const lowered = lowerIntoPlace(value, hint, sourceFile, scope, found);
  const expr = lowered && retargetIntLitCtx(lowered, value, hint);
  if (expr !== undefined) reportIntLitRange(expr, value, hint, sourceFile, found);
  const fits = expr !== undefined && typeKey(expr.type) === typeKey(hint);
  if (fits && found.every((d) => d.category !== 'error')) {
    diagnostics.push(...found);
    return lowered;
  }
  const read = { file: object.file, shown: `${object.shown}.${field}` };
  const items = isArrayLiteralExpression(value) ? value.elements : [];
  const nested = items.some(isArrayLiteralExpression);
  if (!nested && hint.kind === 'array' && items.length === hint.size) {
    const floatWhole = (item: Expression): number =>
      Number(item.getText(sourceFile).endsWith('.0'));
    const ordered = [...items.entries()].sort(([, a], [, b]) => floatWhole(a) - floatWhole(b));
    for (const [i, item] of ordered) {
      const before = diagnostics.length;
      const at = `${field}[${String(i)}]`;
      lowerFieldValue(item, hint.elem, object, at, sourceFile, scope, diagnostics);
      if (diagnostics.slice(before).some((d) => d.category === 'error')) return undefined;
    }
  }
  const sentence = nested
    ? nestedListSentence(read)
    : misfitSentence(read, written(value, sourceFile), authorTypeText(hint));
  pushDiag(diagnostics, sourceFile, value, sentence, TS_CODES.IMPORT);
  return undefined;
}
