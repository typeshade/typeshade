import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Expression, Node, VariableDeclaration } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { reassignedAnywhere } from '../../abstract-const/reassigned-anywhere.js';
import { returnsThis } from '../../class-names/method-shape.js';
import { declarationOf } from '../closures.js';
import { memberFrom, type ClassChain } from './reach-lookup.js';
import { isAssertion } from '../../syntax/wrapper.js';

export type NamesObject = 'always' | 'sometimes' | undefined;

export class SelfNames {
  private readonly names = new Map<Node, NamesObject>();

  constructor(private readonly chain: ClassChain) {}

  naming(input: Expression, self: NamesObject): NamesObject {
    if (isParenthesizedExpression(input) || isAssertion(input) || isNonNullExpression(input)) {
      return this.naming(input.expression, self);
    }
    if (input.kind === SyntaxKind.ThisKeyword) return self;
    if (isIdentifier(input)) {
      const decl = declarationOf(input);
      return decl === undefined ? undefined : this.names.get(decl);
    }
    if (isCallExpression(input) && isPropertyAccessExpression(input.expression)) {
      const { expression, name } = input.expression;
      const receiver = this.naming(expression, self);
      if (receiver === undefined) return undefined;
      const method = memberFrom(this.chain, 0, name.text, 'method');
      return method !== undefined && returnsThis(method.node.body) ? receiver : undefined;
    }
    return undefined;
  }

  within(scope: readonly (readonly [Node, NamesObject])[], run: () => void): void {
    const before = scope.map(([decl]) => [decl, this.names.get(decl)] as const);
    for (const [decl, name] of scope) this.names.set(decl, name);
    run();
    for (const [decl, name] of before) this.names.set(decl, name);
  }

  private aliasOf(n: VariableDeclaration, self: NamesObject): NamesObject {
    const value = n.initializer === undefined ? undefined : this.naming(n.initializer, self);
    const isFixed = (n.parent.flags & NodeFlags.Const) !== 0 || !reassignedAnywhere(n);
    return value === 'always' && !isFixed ? 'sometimes' : value;
  }

  withAliasesOf(body: Node, self: NamesObject, run: () => void): void {
    const locals: VariableDeclaration[] = [];
    const collect = (n: Node): void => {
      if (isVariableDeclaration(n) && isIdentifier(n.name)) locals.push(n);
      n.forEachChild(collect);
    };
    collect(body);
    this.within(
      locals.map((n) => [n, undefined]),
      () => {
        for (let grew = true; grew;) {
          grew = false;
          for (const n of locals) {
            const name = this.names.get(n) === undefined ? this.aliasOf(n, self) : undefined;
            if (name === undefined) continue;
            this.names.set(n, name);
            grew = true;
          }
        }
        run();
      },
    );
  }
}
