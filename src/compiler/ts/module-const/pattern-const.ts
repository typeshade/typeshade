import type { SourceFile, VariableDeclaration } from 'typescript/ast';
import { isElementAccessExpression, isIdentifier } from 'typescript/ast/is';
import type { ConstDecl } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import { LoweringScope, refuseModuleName, refusedDeclarationsOf } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { boundNames } from '../patterns/bound-names.js';
import { notAListRefusal, positionsRefusal } from '../patterns/element-refusal.js';
import { patternRefusal } from '../patterns/pattern-refusal.js';
import { positionsTaken } from '../written-context.js';

export function refusePattern(
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const refusal = patternRefusal(decl) ?? {
    at: decl.initializer ?? decl.name,
    message:
      decl.initializer === undefined
        ? 'A destructuring declaration needs a value to read from, e.g. const { x, y } = v.'
        : 'A module pattern takes an object literal of plain fields, { name: value }. ' +
          'Write each field by its name.',
    code: TS_CODES.TOP_LEVEL,
  };
  diagnostics.push(makeDiagnostic(sourceFile, refusal.at, refusal.message, refusal.code));
  for (const name of boundNames(decl.name)) {
    refusedDeclarationsOf(scope.calleeTable()).add(name);
    refuseModuleName(sourceFile, name);
  }
}

export function refuseShortList(
  decl: VariableDeclaration,
  held: ConstDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const taken = isIdentifier(decl.name) ? positionsTaken(sourceFile, decl.name.text) : undefined;
  if (taken === undefined) return false;
  const { type } = held;
  const isList =
    type.kind === 'array' && type.size !== undefined && type.sizeOverride === undefined;
  if (isList && taken <= type.size!) return false;
  const refusal = isList ? positionsRefusal(decl, taken, type.size!) : notAListRefusal(decl);
  diagnostics.push(makeDiagnostic(sourceFile, refusal.at, refusal.message, refusal.code));
  return true;
}

export function readsRefusedList(decl: VariableDeclaration, refused: ReadonlySet<string>): boolean {
  const init = decl.initializer;
  return (
    init !== undefined &&
    isElementAccessExpression(init) &&
    isIdentifier(init.expression) &&
    refused.has(init.expression.text)
  );
}
