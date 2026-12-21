import type { Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isPrivateIdentifier,
  isStringLiteral,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { isDirectiveStatement } from '../../compiler/ts/directive-statement.js';
import { WGSL_BUILTIN_NAMES } from '../ambient.js';
import { guardedDecoratorAt } from '../definition/guarded-decorator.js';
import { nodeAtPosition } from '../positions.js';
import { isInAmbientLibrary } from '../references/node-location.js';
import type { ProgramView } from '../session/program-view.js';

function isBuiltinNameString(sourceFile: SourceFile, offset: number): boolean {
  const node = nodeAtPosition(sourceFile, offset);
  if (!isStringLiteralLikeNode(node)) return false;
  const call = node.parent;
  return (
    isCallExpression(call) &&
    isIdentifier(call.expression) &&
    call.expression.text === 'builtin' &&
    call.arguments[0] === node &&
    WGSL_BUILTIN_NAMES.includes(node.text)
  );
}

function isUseTypeshadeDirective(sourceFile: SourceFile, offset: number): boolean {
  const node = nodeAtPosition(sourceFile, offset);
  return isStringLiteral(node) && isDirectiveStatement(node.parent);
}

export function isRenameRefusedBySyntax(sourceFile: SourceFile, offset: number): boolean {
  return (
    isUseTypeshadeDirective(sourceFile, offset) ||
    isBuiltinNameString(sourceFile, offset) ||
    guardedDecoratorAt(sourceFile, offset) !== undefined
  );
}

export function isRenameRefusedForSymbol(view: ProgramView, symbol: Symbol): boolean {
  const declarations = symbol.declarations.flatMap((handle) => {
    const node: Node | undefined = handle.resolve(view.project);
    return node === undefined ? [] : [node];
  });
  return (
    declarations.length === 0 ||
    declarations.some((declaration) => isInAmbientLibrary(view, declaration))
  );
}

export function isRenameableName(node: Node): boolean {
  return isIdentifier(node) || isPrivateIdentifier(node) || isStringLiteralLikeNode(node);
}
