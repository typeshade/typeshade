// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { ObjectLiteralExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { eachExpr } from '../../../../core/ir/visit.js';
import { TS_CODES } from '../../codes.js';
import type { Binding } from '../../binding-model.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isObjectType } from '../../object-type.js';
import { constructInOrder, type Written } from '../../union/ordered-operands.js';
import { pushDiag } from '../push-diag.js';

type Construct = Extract<Expr, { op: 'construct' }>;

const isOwnParameter = (b: Binding): boolean =>
  b.kind === 'param' && b.capture === undefined && !b.name.startsWith('#');

function mayChange(e: Expr, scope: LoweringScope): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op !== 'varref' && x.op !== 'param') return;
    const b = scope.resolveIr(x.name);
    const steady = b !== undefined && (!b.mutable || isOwnParameter(b));
    if (!steady || isObjectType(x.type)) found = true;
  });
  return found;
}

function overtakes(made: Construct, order: readonly Written[], scope: LoweringScope): boolean {
  const operands = order.map(({ value }) => {
    const expr = typeof value === 'number' ? made.args[value]! : value;
    const runs = scope.runsCode(expr);
    return { at: value, runs, touches: runs || mayChange(expr, scope) };
  });
  return operands.some(
    (a, i) =>
      typeof a.at !== 'number' ||
      operands
        .slice(i + 1)
        .some(
          (b) =>
            typeof b.at === 'number' &&
            (a.at as number) > b.at &&
            ((a.runs && b.touches) || (b.runs && a.touches)),
        ),
  );
}

export function constructFields(
  made: Construct,
  order: readonly Written[],
  node: ObjectLiteralExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (scope.canHoist() || !overtakes(made, order, scope)) {
    return constructInOrder(made, order, scope);
  }
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${node.getText(sourceFile)}" calls a function in a field, and its fields are not written in ` +
      `the order that the type declares. Here the call would run in the declared order, and ` +
      `TypeScript runs it in the written one, which is not supported yet. Write the fields in the ` +
      `declared order, or put the object in a const on a line of its own first.`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}
