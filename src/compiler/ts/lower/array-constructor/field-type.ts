import { NodeFlags } from 'typescript/ast';
import type { CallExpression, Expression, NumericLiteral, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isCallExpression,
  isFunctionExpression,
  isIdentifier,
  isNewExpression,
  isNumericLiteral,
  isVariableStatement,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T } from '../../../../core/ir/types.js';
import { isIntegerLiteralTree } from '../../lit-coerce.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { constructedLength, fillFormOf, unparenthesized } from './form.js';

function moduleConstInitializer(name: string, sourceFile: SourceFile): Expression | undefined {
  for (const statement of sourceFile.statements) {
    if (!isVariableStatement(statement)) continue;
    if ((statement.declarationList.flags & NodeFlags.Const) === 0) continue;
    for (const d of statement.declarationList.declarations) {
      if (isIdentifier(d.name) && d.name.text === name) return d.initializer;
    }
  }
  return undefined;
}

function writtenLength(e: Expression, sourceFile: SourceFile): number | undefined {
  const x = unparenthesized(e);
  if (isNumericLiteral(x)) return Number(x.text);
  if (!isIdentifier(x)) return undefined;
  const init = moduleConstInitializer(x.text, sourceFile);
  return init !== undefined && isNumericLiteral(unparenthesized(init))
    ? Number((unparenthesized(init) as NumericLiteral).text)
    : undefined;
}

function fromElement(
  call: CallExpression,
  sourceFile: SourceFile,
  elementOf: (e: Expression, sourceFile: SourceFile) => ShaderType | undefined,
): ShaderType | undefined {
  const fn = call.arguments[1] === undefined ? undefined : unparenthesized(call.arguments[1]);
  if (fn === undefined || !(isArrowFunction(fn) || isFunctionExpression(fn))) return undefined;
  if (fn.type !== undefined) return mapTsTypeToShaderType(fn.type, sourceFile, undefined);
  return isBlock(fn.body) ? undefined : elementOf(fn.body, sourceFile);
}

export function constructedArrayType(
  e: Expression,
  sourceFile: SourceFile,
  elementOf: (e: Expression, sourceFile: SourceFile) => ShaderType | undefined,
): ShaderType | undefined {
  const length = constructedLength(e);
  const n = length === undefined ? undefined : writtenLength(length, sourceFile);
  if (n === undefined || !Number.isInteger(n) || n < 1) return undefined;
  const x = unparenthesized(e);
  let elem: ShaderType | undefined;
  if (isNewExpression(x)) elem = f32T;
  else if (isCallExpression(x) && fillFormOf(x) !== undefined) {
    const value = x.arguments[0];
    elem =
      value === undefined || isIntegerLiteralTree(value) ? undefined : elementOf(value, sourceFile);
  } else if (isCallExpression(x)) elem = fromElement(x, sourceFile, elementOf);
  return elem === undefined ? undefined : { kind: 'array', elem, size: n };
}
