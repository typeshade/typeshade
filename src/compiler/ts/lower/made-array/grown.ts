// Implements: Rule 8.23 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrayLiteralExpression,
  BinaryExpression,
  Block,
  ElementAccessExpression,
  Identifier,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isFunctionLike,
  isIterationStatement,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import { typeEq, type ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
import { shortText } from '../array-constructor/form.js';
import { MADE_ADMITS, MADE_ELEMENTS } from './candidate.js';
import { bindMade, ownBody, refusedPlace, say, type GrownUse, type MadeAt } from './lower.js';
import { refuseSharedStores } from './identity.js';
import { sayOnceAt, setMadeLowering } from './registry.js';
import type { Loop } from './nest.js';
import { isObjectType } from '../../object-type.js';

function innermostLoop(n: Node, body: Block): Loop | undefined {
  for (let at = n.parent; at !== body && !isFunctionLike(at); at = at.parent)
    if (isIterationStatement(at, false)) return at;
  return undefined;
}

function written(access: ElementAccessExpression): boolean {
  const p = access.parent;
  if (isBinaryExpression(p) && p.left === access)
    return (
      p.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      p.operatorToken.kind <= SyntaxKind.LastAssignment
    );
  return isPrefixUnaryExpression(p) || isPostfixUnaryExpression(p);
}

function isPlainAssignment(e: BinaryExpression): boolean {
  return e.operatorToken.kind === SyntaxKind.EqualsToken;
}

function beforeFirstLoop(access: Node, body: Block, sf: SourceFile): boolean {
  if (innermostLoop(access, body) !== undefined) return false;
  let first: number | undefined;
  const visit = (n: Node): void => {
    if (first !== undefined || isFunctionLike(n)) return;
    if (isIterationStatement(n, false)) first = n.getStart(sf);
    else n.forEachChild(visit);
  };
  body.forEachChild(visit);
  return first === undefined || access.getStart(sf) < first;
}

function grownUse(name: string, fn: string, at: MadeAt): GrownUse {
  return (use, body) => {
    const p = use.parent;
    if (
      isPropertyAccessExpression(p) &&
      p.expression === use &&
      p.name.text === 'push' &&
      isCallExpression(p.parent) &&
      p.parent.expression === p
    ) {
      const call = shortText(p.parent);
      if (innermostLoop(p.parent, body) === undefined) {
        sayOnceAt(at.scope.owner()!, p.parent);
        say(
          at,
          p.parent,
          `"${call}" pushes onto "${name}", the array "${fn}" grows and returns, outside every ` +
            `loop, and that is not supported yet. Push onto it inside a loop of "${fn}".`,
        );
        return 'refused';
      }
      return 'fine';
    }
    if (isElementAccessExpression(p) && p.expression === use) {
      if (!beforeFirstLoop(p, body, at.sourceFile)) return 'fine';
      const plain = written(p) && isBinaryExpression(p.parent) && isPlainAssignment(p.parent);
      say(
        at,
        p,
        plain
          ? `"${shortText(p.parent)}" writes an element of "${name}", the array "${fn}" grows ` +
              `with push, before its first loop, which adds an element outside every loop, and ` +
              `that is not supported yet. Push onto it inside a loop of "${fn}".`
          : `"${shortText(p)}" reads an element of "${name}", the array "${fn}" grows with ` +
              `push, before anything is pushed onto it; a read past its length is not supported ` +
              `yet. Read it after the loop that pushes onto it.`,
      );
      return 'refused';
    }
    return 'other';
  };
}

export function lowerGrown(
  decl: VariableDeclaration,
  form: ArrayLiteralExpression,
  target: ShaderType & { kind: 'array' },
  at: MadeAt,
): Expr {
  const stub = at.scope.owner()!;
  const fn = stub.name;
  const name = (decl.name as Identifier).text;
  const elem = target.elem;
  const refused = (): Expr => bindMade(decl, stub, target, at).ref;
  const ret = stub.ret.kind === 'array' ? stub.ret.elem : undefined;
  if (
    elem.kind === 'scalar'
      ? !MADE_ELEMENTS.has(elem.scalar)
      : ret === undefined || !typeEq(elem, ret)
  ) {
    say(
      at,
      decl,
      `"${name}" grows an array of ${authorTypeText(elem)} with push, and that is not ` +
        `supported yet; ${MADE_ADMITS}.`,
    );
    return refused();
  }
  if (refusedPlace(decl, stub, fn, at, grownUse(name, fn, at))) return refused();
  const pushed = isObjectType(elem) ? refuseSharedStores(decl, ownBody(at), fn, at) : 'own';
  if (pushed === undefined) return refused();
  const bound = bindMade(decl, stub, target, at);
  setMadeLowering(stub, {
    decl,
    param: bound.param,
    element: elem,
    length: { op: 'lit', type: { kind: 'scalar', scalar: 'u32' }, value: 0 },
    lengthNode: form,
    grown: true,
    ...(pushed === 'one' ? { pushedOne: true as const } : {}),
    form: shortText(decl),
    lengthText: '',
  });
  return bound.ref;
}
