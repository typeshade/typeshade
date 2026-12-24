// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isObjectLiteralExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { holdsF64 } from '../../../../core/passes/fp64-lower/usage.js';
import { callsConstructor } from '../../abstract-const/constructor-callee.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { captureExpressionRecords } from '../../symbols.js';
import { foldsInDoubles } from '../../typed-float-lit.js';
import { namePath } from '../new-target/scope.js';
import { captureValueTypes } from '../optional-values/value-types.js';

type Lower = (into: TsCompilerDiagnostic[]) => Expr | undefined;

const CONVERTS_TO_DOUBLES = /^(vec[234])?f64$/;
const NARROWER = /^(f32|f16|i32|u32|bool|vec[234][iufhb]?|mat[234](x[234])?[fh]?)$/;

const ARITHMETIC: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
  SyntaxKind.AsteriskAsteriskToken,
]);

const mayHoldDoubles = (type: ShaderType | undefined): boolean =>
  type !== undefined &&
  (type.kind === 'struct' || (type.kind === 'array' ? mayHoldDoubles(type.elem) : holdsF64(type)));

const isRound = (node: Node): boolean =>
  isPropertyAccessExpression(node) && node.getText() === 'Math.fround';

const givesNoDouble = (node: Node): boolean =>
  isCallExpression(node)
    ? callsConstructor(node, NARROWER) || isRound(node.expression)
    : isBinaryExpression(node) && !ARITHMETIC.has(node.operatorToken.kind);

const readsDouble = (node: Node, scope: LoweringScope): boolean => {
  if (isIdentifier(node) && CONVERTS_TO_DOUBLES.test(node.text)) return true;
  const path = isIdentifier(node) || isPropertyAccessExpression(node) ? namePath(node) : undefined;
  return (
    path !== undefined && mayHoldDoubles(scope.resolveIr(path.map((n) => n.text).join('_'))?.type)
  );
};

const doubles = new WeakMap<Node, boolean>();

function mayBeDouble(node: Node, scope: LoweringScope): boolean {
  const known = doubles.get(node);
  if (known !== undefined) return known;
  const may =
    readsDouble(node, scope) ||
    (!givesNoDouble(node) && node.forEachChild((c) => mayBeDouble(c, scope) || undefined) === true);
  doubles.set(node, may);
  return may;
}

export function lowerDoublePart(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  lower: Lower,
): Expr | undefined {
  if (!foldsInDoubles() || scope.f64ConstantType() !== undefined) return undefined;
  if (isArrayLiteralExpression(node) || isObjectLiteralExpression(node)) return undefined;
  if (!mayBeDouble(node, scope)) return undefined;
  const messages: TsCompilerDiagnostic[] = [];
  const records = captureExpressionRecords(sourceFile, () =>
    captureValueTypes(() =>
      scope.withF64ConstPrecision({ kind: 'vec64', n: 2 }, () => lower(messages)),
    ),
  );
  const value = records.value.value;
  if (value === undefined || !holdsF64(value.type)) return undefined;
  records.commit();
  records.value.commit();
  diagnostics.push(...messages);
  return value;
}
