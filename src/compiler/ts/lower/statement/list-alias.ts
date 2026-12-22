import ts from 'typescript'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../../core/ir/nodes.js';
import { typeKey } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { callGivesNewObject } from '../../new-object.js';
import { bare, rootOf } from '../../object-reference/places.js';
import { pushDiag } from '../push-diag.js';
import { rootName } from './list-source.js';
import { truncate } from './truncate.js';

function leavesOf(list: ts.Expression): readonly ts.Expression[] {
  const x = bare(list);
  return ts.isConditionalExpression(x) ? [...leavesOf(x.whenTrue), ...leavesOf(x.whenFalse)] : [x];
}

const isPlaceWritten = (e: ts.Expression): boolean =>
  ts.isIdentifier(e) || ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e);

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
  if (elements.length === 0) return false;
  const leaves = leavesOf(right);
  const text = (e: ts.Expression): string => truncate(e.getText(sourceFile));
  const refuse = (node: ts.Expression, message: string): true => {
    pushDiag(diagnostics, sourceFile, node, message, TS_CODES.UNSUPPORTED);
    return true;
  };
  const given = leaves.find(
    (e) => !isPlaceWritten(e) && !callGivesNewObject(e, sourceFile, value.type),
  );
  if (given !== undefined)
    return refuse(
      given,
      `"${text(given)}" may give back an array that already has a name, and this list assignment ` +
        `writes elements of such an array. TypeScript reads each element of the list just before ` +
        `it stores it, which is not supported yet for a list that a call gives back. Copy the ` +
        `list first: ${text(given)}.slice().`,
    );
  if (leaves.length === 1 || value.op === 'select') return false;
  const roots = elements.map(rootName);
  const shared = leaves.find((e) => {
    const name = isPlaceWritten(e) ? rootOf(e)?.name.text : undefined;
    const binding = name === undefined ? undefined : scope.resolve(name);
    return binding !== undefined && roots.includes(irNameOf(binding));
  });
  if (shared === undefined) return false;
  return refuse(
    shared,
    `This list assignment writes elements of "${text(shared)}", which it may also take as its ` +
      `list. TypeScript reads each element of the list just before it stores it, which is not ` +
      `supported yet for this choice of lists. Write the choice as an if, with one list ` +
      `assignment in each branch.`,
  );
}
