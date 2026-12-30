import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isForStatement,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { Binding, LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { isFunctionValue } from '../../function-values/registry.js';
import { skipParens } from '../../narrowing/paths.js';
import { isIntegerLiteralTree, reportIntLitRange, retargetIntLitCtx } from '../../lit-coerce.js';
import { fileRunTable } from '../../source-file/run-state.js';
import { isObjectType } from '../../object-type.js';
import { usesOfDeclared, wholeWrite } from '../../object-share/uses.js';
import {
  logicalTypeKey as typeKey,
  mayBeOptional,
  absentOf,
  optionalInner,
  optionalT,
} from '../../optional.js';
import { unionAbsence } from '../../union/registry.js';
import { numericMismatch } from '../../numeric.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { declaringNode } from '../closures.js';
import { absenceTaken, takesFromPlainPlace } from '../optional-values/absence-taken.js';
import { asksOf, mayTakeAbsent } from '../optional-values/asks.js';
import { takesAFunctionWithItsState } from '../optional-values/function-state.js';
import { peek } from '../peek.js';

const FILLS_AN_ABSENT_VALUE = SyntaxKind.QuestionQuestionEqualsToken;

function isRewritten(use: Identifier): boolean {
  let at: Node = use;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const isListed = isArrayLiteralExpression(at.parent) && wholeWrite(use) !== undefined;
  if (isListed || wholeWrite(use) === 'compound') return true;
  const up = at.parent;
  return (
    isBinaryExpression(up) && up.left === at && up.operatorToken.kind === FILLS_AN_ABSENT_VALUE
  );
}

const assignedNames = fileRunTable<ReadonlySet<string>>();

function namesAssignedAbsent(sourceFile: SourceFile): ReadonlySet<string> {
  let names = assignedNames.get(sourceFile);
  if (names !== undefined) return names;
  const found = new Set<string>();
  const visit = (n: Node): void => {
    if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken) {
      const target = skipParens(n.left);
      if (isIdentifier(target) && mayTakeAbsent(n.right, sourceFile)) found.add(target.text);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  assignedNames.set(sourceFile, (names = found));
  return names;
}

function absentAssignedTo(use: Identifier, sourceFile: SourceFile): Expression | undefined {
  let at: Node = use;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const up = at.parent;
  return isBinaryExpression(up) &&
    up.left === at &&
    up.operatorToken.kind === SyntaxKind.EqualsToken &&
    mayTakeAbsent(up.right, sourceFile)
    ? up.right
    : undefined;
}

function typeTaken(
  taken: readonly Expression[],
  init: Expression | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  for (const e of taken) {
    const type = peek(e, sourceFile, scope)?.type;
    if (type !== undefined) return optionalInner(type) ?? type;
  }
  const type = init && peek(init, sourceFile, scope)?.type;
  return type !== undefined && typeKey(type) === 'f32' && !isIntegerLiteralTree(init!)
    ? type
    : undefined;
}

export function keptAbsentType(
  decl: VariableDeclaration,
  written: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  const init = decl.initializer;
  if (!isIdentifier(decl.name)) return undefined;
  const statement = decl.parent.parent;
  if (!isVariableDeclarationList(decl.parent)) return undefined;
  const takesAFunction =
    init !== undefined && takesAFunctionWithItsState(init, sourceFile, scope, written);
  if (!isVariableStatement(statement) && !(takesAFunction && isForStatement(statement)))
    return undefined;
  const isCleared = takesAFunction || (init !== undefined && mayTakeAbsent(init, sourceFile));
  if (!isCleared && !namesAssignedAbsent(sourceFile).has(decl.name.text)) return undefined;
  const uses = usesOfDeclared(decl, regionOf(statement), sourceFile);
  const isAsked = takesAFunction || uses.some((u) => asksOf(u) !== 'no');
  if (!isAsked || uses.some(isRewritten)) return undefined;
  const taken = uses.flatMap((u) => absentAssignedTo(u, sourceFile) ?? []);
  if (isCleared) taken.unshift(init);
  if (taken.length === 0) return undefined;
  if (taken.some((e) => takesFromPlainPlace(e, sourceFile, scope))) return undefined;
  const type = written ?? typeTaken(taken, isCleared ? undefined : init, sourceFile, scope);
  if (type === undefined || optionalInner(type) !== undefined || unionAbsence(type) !== 0)
    return undefined;
  if (
    isFunctionValue(type) &&
    !taken.some((e) => takesAFunctionWithItsState(e, sourceFile, scope, written))
  )
    return undefined;
  return isObjectType(type) || !mayBeOptional(type)
    ? undefined
    : optionalT(type, absenceTaken(taken, sourceFile, scope));
}

export function lowerKeptAbsent(
  decl: VariableDeclaration,
  kept: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (decl.initializer === undefined)
    return absentOf(kept, optionalInner(kept)!, (n) => scope.structByName(n));
  return scope.keepingIf(
    () => {
      const said: TsCompilerDiagnostic[] = [];
      const init = scope.lower.expression(
        underAssertions(decl.initializer!),
        sourceFile,
        scope,
        said,
        kept,
      );
      if (init === undefined || typeKey(init.type) !== typeKey(kept)) return undefined;
      diagnostics.push(...said);
      return init;
    },
    (init) => init !== undefined,
  );
}

export function refusesKeptValue(
  value: Expression,
  type: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const said: TsCompilerDiagnostic[] = [];
  const read = scope.withoutTrace(() =>
    scope.lower.expression(value, sourceFile, scope, said, type),
  );
  const plain = read && retargetIntLitCtx(read, value, type);
  if (plain !== undefined) reportIntLitRange(plain, value, type, sourceFile, said);
  const fits = plain !== undefined && typeKey(plain.type) === typeKey(type);
  if (fits && !said.some((d) => d.category === 'error')) return false;
  if (said.length > 0) diagnostics.push(...said);
  else
    pushDiag(
      diagnostics,
      sourceFile,
      value,
      numericMismatch('assign', type, plain?.type ?? type),
      TS_CODES.TYPE_MISMATCH,
    );
  return true;
}

const regionOf = (statement: Node): Node =>
  isForStatement(statement) ? statement : statement.parent;

function namesAFunctionPlace(
  decl: VariableDeclaration,
  kept: ShaderType,
  sourceFile: SourceFile,
): boolean {
  if (decl.initializer === undefined || !isFunctionValue(optionalInner(kept))) return false;
  const place = underAssertions(decl.initializer);
  if (!isIdentifier(place) && !isPropertyAccessExpression(place)) return false;
  return !usesOfDeclared(decl, regionOf(decl.parent.parent), sourceFile).some(wholeWrite);
}

export function defineKeptAbsent(
  decl: VariableDeclaration,
  name: string,
  kept: ShaderType,
  mutable: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Binding {
  const bound = scope.define({
    kind: 'local',
    name,
    type: kept,
    mutable,
    keepsAbsent: true,
    namesAPlace: namesAFunctionPlace(decl, kept, sourceFile),
  });
  const type = optionalInner(kept)!;
  scope.recordDeclaration(sourceFile, decl.name, { name, kind: 'local', type, mutable });
  scope.bindDeclaration(declaringNode(decl, name), bound);
  return bound;
}
