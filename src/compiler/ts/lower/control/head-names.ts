import { NodeFlags } from 'typescript/ast';
import type { SourceFile, VariableDeclaration, VariableDeclarationList } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { TS_CODES } from '../../codes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { mathDeclarationOf } from '../../math-binding.js';
import { declaresFunction } from '../local-functions/declares-function.js';
import { peek } from '../peek.js';
import { isOpenCounter } from '../../use-inference.js';
import { isHeaderCounter } from './for-header.js';
import { pushDiag } from '../push-diag.js';
import { redeclaresVar } from '../statement/declaration-checks.js';
import { isObjectOrList } from '../../object-type.js';

export function onlyNamesItsValue(
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  if (declaresFunction(decl) || mathDeclarationOf(decl, sourceFile) !== undefined) return true;
  const type = typeOfInitializer(decl, sourceFile, scope);
  return type !== undefined && isObjectOrList(type);
}

const typeOfInitializer = (
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined => decl.initializer && peek(decl.initializer, sourceFile, scope)?.type;

export const mayBeACounter = (
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean =>
  isHeaderCounter(decl, sourceFile) &&
  !isOpenCounter(sourceFile, decl) &&
  typeOfInitializer(decl, sourceFile, scope)?.kind !== 'struct';

export function refuseVarOfTheFunction(
  head: VariableDeclarationList,
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if ((head.flags & (NodeFlags.Let | NodeFlags.Const)) !== 0 || !isIdentifier(decl.name)) {
    return false;
  }
  const name = decl.name.text;
  const isObjectOfTheFunction = !scope.hasInCurrent(name) && redeclaresVar(decl, name);
  if (!declaresFunction(decl) && !isObjectOfTheFunction) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    decl,
    '`var` is not allowed. Use `let` (mutable) or `const` (immutable).',
    TS_CODES.HOST_STMT,
  );
  return true;
}
