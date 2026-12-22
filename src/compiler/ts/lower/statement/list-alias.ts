import ts from 'typescript'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../../core/ir/nodes.js';
import { typeKey } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { callGivesNewObject, isObjectType } from '../../new-object.js';
import { bare, rootOf } from '../../object-reference/places.js';
import { membersNamed } from '../../source-types.js';
import { pushDiag } from '../push-diag.js';
import { rootName } from './list-source.js';
import { truncate } from './truncate.js';

interface Leaf {
  readonly at: ts.Expression;
  readonly copied: ts.Expression;
}

function leavesOf(list: ts.Expression, copied?: ts.Expression): readonly Leaf[] {
  const x = bare(list);
  if (ts.isConditionalExpression(x))
    return [...leavesOf(x.whenTrue, copied), ...leavesOf(x.whenFalse, copied)];
  if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    return [...leavesOf(x.left, copied ?? x), ...leavesOf(x.right, copied ?? x)];
  return [{ at: x, copied: copied ?? x }];
}

const isAbsent = (e: ts.Expression): boolean =>
  e.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(e) && e.text === 'undefined');

function isStoredPlace(e: ts.Expression, sourceFile: ts.SourceFile): boolean {
  if (ts.isIdentifier(e)) return true;
  if (ts.isElementAccessExpression(e)) return isStoredPlace(bare(e.expression), sourceFile);
  if (!ts.isPropertyAccessExpression(e)) return e.kind === ts.SyntaxKind.ThisKeyword;
  if (membersNamed(e.name.text, sourceFile).some(ts.isGetAccessorDeclaration)) return false;
  return isStoredPlace(bare(e.expression), sourceFile);
}

export function refuseAliasedList(
  places: readonly Expr[],
  value: Expr,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const elements = places.filter(
    (p) => p.op === 'index' && typeKey(p.base.type) === typeKey(value.type),
  );
  if (elements.length === 0 || elements.some((p) => isObjectType(p.type))) return false;
  const leaves = leavesOf(right);
  const text = (e: ts.Expression): string => truncate(e.getText(sourceFile));
  const refuse = (node: ts.Expression, message: string): true => {
    pushDiag(diagnostics, sourceFile, node, message, TS_CODES.UNSUPPORTED);
    return true;
  };
  const given = leaves.find(
    ({ at }) =>
      !isStoredPlace(at, sourceFile) &&
      !isAbsent(at) &&
      !callGivesNewObject(at, sourceFile, value.type),
  );
  if (given !== undefined) {
    const { at, copied } = given;
    const copy = at === copied ? text(at) : `(${text(copied)})`;
    return refuse(
      at,
      `"${text(at)}" may give back an array that already has a name, and this list assignment ` +
        `writes elements of such an array. TypeScript reads each element of the list just before ` +
        `it stores it, which is not supported yet for a list that a call gives back. Copy the ` +
        `list first: ${copy}.slice().`,
    );
  }
  if (leaves.length === 1 || value.op === 'select') return false;
  const roots = elements.map(rootName);
  const shared = leaves.find(({ at }) => {
    const name = isStoredPlace(at, sourceFile) ? rootOf(at)?.name.text : undefined;
    const binding = name === undefined ? undefined : scope.resolve(name);
    return binding !== undefined && roots.includes(irNameOf(binding));
  });
  if (shared === undefined) return false;
  return refuse(
    shared.at,
    `This list assignment writes elements of "${text(shared.at)}", which it may also take as its ` +
      `list. TypeScript reads each element of the list just before it stores it, which is not ` +
      `supported yet for this choice of lists. Write the choice as an if, with one list ` +
      `assignment in each branch.`,
  );
}
