import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { THIS_CAPTURE, type CaptureKey, type LoweringScope } from '../../context.js';
import { declarationOf } from '../closures.js';

export function bare(e: Expression): Expression {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
}

export function rootKey(e: Expression, scope: LoweringScope): CaptureKey | undefined {
  let x = bare(e);
  while (isPropertyAccessExpression(x) || isElementAccessExpression(x)) {
    x = bare(x.expression);
  }
  if (x.kind === SyntaxKind.ThisKeyword) {
    return scope.resolve('this') !== undefined ? THIS_CAPTURE : undefined;
  }
  return isIdentifier(x) ? declarationOf(x) : undefined;
}

export function pathRoot(e: Expr): Expr | undefined {
  switch (e.op) {
    case 'varref':
    case 'param':
    case 'constref':
      return e;
    case 'member':
    case 'index':
      return pathRoot(e.base);
    default:
      return undefined;
  }
}

export function rebase(
  e: Expr,
  root: Expr,
  fresh: (base: string) => string,
  hoisted: { name: string; type: ShaderType; arg: Expr }[],
): Expr {
  switch (e.op) {
    case 'member':
      return { ...e, base: rebase(e.base, root, fresh, hoisted) };
    case 'index': {
      const base = rebase(e.base, root, fresh, hoisted);
      if (e.idx.op === 'lit') return { ...e, base };
      const name = fresh('at');
      hoisted.push({ name, type: e.idx.type, arg: e.idx });
      return { ...e, base, idx: { op: 'param', type: e.idx.type, name } };
    }
    default:
      return root;
  }
}

export function pathKey(e: Expr): string {
  switch (e.op) {
    case 'varref':
    case 'param':
    case 'constref':
      return e.name;
    case 'member':
      return `${pathKey(e.base)}.${e.field}`;
    case 'index':
      return `${pathKey(e.base)}[${e.idx.op === 'lit' ? String(e.idx.value) : '?'}]`;
    default:
      return '?';
  }
}
