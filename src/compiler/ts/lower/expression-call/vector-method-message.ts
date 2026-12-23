import { peekingReads } from '../../abstract-const.js';
import type { CallExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isStringLiteral } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { expectedArity, isCanonicalMathFn } from '../../math-alias.js';
import { SCALAR_CAST } from '../../numeric.js';
import { checkMathArgs } from '../math-args.js';
import { parseSwizzle } from '../../swizzle.js';

export function vectorMethodMessage(
  node: CallExpression,
  callee: PropertyAccessExpression,
  recv: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
): string {
  const v = callee.expression.getText(sourceFile);
  const method = callee.name.text;
  const vector = authorTypeText(recv.type);
  const head = `${vector} has no method "${method}"`;
  const only = node.arguments.length === 1 ? node.arguments[0] : undefined;
  if (method === 'swizzle' && only !== undefined && isStringLiteral(only)) {
    if (parseSwizzle(recv.type, only.text).ok) {
      return `${head}: a swizzle is written as a member, ${v}.${only.text}.`;
    }
  }
  const texts = node.arguments.map((a) => a.getText(sourceFile));
  const call = (args: readonly string[]): string =>
    `${head}: call the builtin, ${method}(${[v, ...args].join(', ')}).`;
  if ((method === 'any' || method === 'all') && node.arguments.length === 0) {
    if (recv.type.kind === 'vec' && recv.type.elem === 'bool') return call([]);
  } else if (isCanonicalMathFn(method) && SCALAR_CAST[method] === undefined) {
    const scratch: TsCompilerDiagnostic[] = [];
    const args = peekingReads(() =>
      node.arguments.map((a) => scope.lower.expression(a, sourceFile, scope, scratch)),
    );
    const takes = (list: Expr[]): boolean =>
      (expectedArity(method) ?? list.length) === list.length &&
      checkMathArgs(method, method, list, node, sourceFile, []);
    if (args.every((a): a is Expr => a !== undefined)) {
      if (takes([recv, ...args])) return call(texts);
      const elem = recv.type.kind === 'vec' ? recv.type.elem : undefined;
      const splat = (a: Expr): boolean => a.type.kind === 'scalar' && a.type.scalar === elem;
      if (
        args.some(splat) &&
        takes([recv, ...args.map((a) => (splat(a) ? { ...a, type: recv.type } : a))])
      ) {
        return call(args.map((a, i) => (splat(a) ? `${vector}(${texts[i]!})` : texts[i]!)));
      }
    }
  }
  return `${head}: a vector's members are its components, ${v}.x or ${v}.xy.`;
}
