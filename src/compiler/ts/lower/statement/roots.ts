import ts from 'typescript';
import { LoweringScope, type Binding } from '../../context.js';
import { emittedMemberName } from '../../class-names.js';
import { inheritedPrivateStaticField, staticFieldRead, staticOwnerOf } from '../class-access.js';

/** A write through `v.x`, `ps[i].a` or `o.pos` lands on the binding at the root of the
 *  chain, so that is the binding whose writability decides it: the same parameter and const
 *  checks the identifier and element-access targets already make, made on the root instead
 *  of on the chain. Returns the root identifier, or undefined for a chain rooted in
 *  something that is not a name (a call result, a constructor). */
export function rootLValueName(node: ts.Expression): ts.Identifier | ts.ThisExpression | undefined {
  if (ts.isIdentifier(node)) return node;
  if (node.kind === ts.SyntaxKind.ThisKeyword) return node as ts.ThisExpression;
  if (ts.isParenthesizedExpression(node)) return rootLValueName(node.expression);
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return rootLValueName(node.expression);
  }
  return undefined;
}

/** The static field at the root of a member or element chain, `C.v` in `C.v.x = 1.` or `this.v`
 *  in a static member, with how a message names it; undefined for a chain rooted in a value. */
export function staticRootOf(
  node: ts.Expression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
  into = false,
):
  | { binding: Binding; owner: string; written: string; whole: boolean }
  | { refused: string }
  | { said: true }
  | undefined {
  const target = unwrapParens(node);
  let at = target;
  for (;;) {
    if (ts.isPropertyAccessExpression(at)) {
      const owner = staticOwnerOf(at.expression, scope);
      if (owner !== undefined) {
        const binding = staticFieldRead(owner, at.name.text, scope, sourceFile)?.binding;
        // `whole`: the write is to the static itself, not into what it holds.
        if (binding !== undefined) {
          return { binding, owner, written: at.name.text, whole: at === target && !into };
        }
        // A static field whose initializer was refused said why there, and a write of it adds
        // nothing (Rule 12.4).
        if (scope.declarationRefused(`${owner}_${emittedMemberName(at.name.text)}`)) {
          return { said: true };
        }
        // `this.#n += 1.` in a static body a class inherits, `#n` being the declaring class's.
        const refused = inheritedPrivateStaticField(owner, at.name.text, scope, sourceFile);
        return refused === undefined ? undefined : { refused };
      }
      at = unwrapParens(at.expression);
      continue;
    }
    if (ts.isElementAccessExpression(at)) {
      at = unwrapParens(at.expression);
      continue;
    }
    return undefined;
  }
}

export function unwrapParens(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? unwrapParens(node.expression) : node;
}
