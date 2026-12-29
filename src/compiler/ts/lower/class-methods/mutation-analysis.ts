import { SyntaxKind } from 'typescript/ast';
import type { ConciseBody, Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { structT } from '../../../../core/ir/types.js';
import type { CollectedStruct } from '../../struct-model.js';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import { returnsThis } from '../../class-names/method-shape.js';
import { writesThroughArgument } from '../references.js';
import { isOwnPart, ownParts } from '../../object-reference.js';
import { callbackWritesArray } from '../../object-reference/callback-writes.js';
import type { MemberFunction } from './model.js';
import { unparen } from './model.js';
import { accessorHalf } from '../../class-names/accessor-half.js';
import { superKey, eachSuperRef } from './super-refs.js';
import type { ClassBody } from './collected-types.js';
import { memberNameOf } from '../../structs/field-function.js';

const memberKeyOf = (node: MemberFunction): string | undefined => {
  const written = writtenMemberName(memberNameOf(node));
  if (written === undefined) return undefined;
  const half = accessorHalf(node);
  return half === undefined ? written : `${half} ${written}`;
};

function writesThis(
  body: ConciseBody,
  self: string,
  table: MutationTable,
  byName: ReadonlyMap<string, CollectedStruct>,
): boolean {
  const sourceFile = body.getSourceFile();
  const parts = ownParts(body, sourceFile);
  const rootedInThis = (e: Expression): boolean => isOwnPart(e, parts, sourceFile);
  const placeType = (e: Expression): ShaderType | undefined => {
    const x = unparen(e);
    if (x.kind === SyntaxKind.ThisKeyword) return structT(self);
    if (isIdentifier(x)) {
      const part = parts.get(x.text);
      if (part === undefined) return undefined;
      const from = placeType(part.from);
      return part.element ? (from?.kind === 'array' ? from.elem : undefined) : from;
    }
    if (isPropertyAccessExpression(x)) {
      const base = placeType(x.expression);
      if (base?.kind !== 'struct') return undefined;
      const field = emittedMemberName(x.name.text);
      return byName.get(base.name)?.decl.fields.find((f) => f.name === field)?.type;
    }
    if (isElementAccessExpression(x)) {
      const base = placeType(x.expression);
      return base?.kind === 'array' ? base.elem : undefined;
    }
    if (isCallExpression(x) && isPropertyAccessExpression(x.expression)) {
      const base = placeType(x.expression.expression);
      return base?.kind === 'struct' && table.chainable(base.name).has(x.expression.name.text)
        ? base
        : undefined;
    }
    return undefined;
  };
  const changes = (receiver: Expression, key: string): boolean => {
    const t = placeType(receiver);
    return t?.kind === 'struct' && table.keys(t.name).has(key);
  };
  let found = false;
  const walk = (n: Node): void => {
    if (found) return;
    if (
      isBinaryExpression(n) &&
      n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= SyntaxKind.LastAssignment &&
      rootedInThis(n.left)
    ) {
      found = true;
      return;
    }
    if (
      (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
      (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken) &&
      rootedInThis(n.operand)
    ) {
      found = true;
      return;
    }
    if (
      isCallExpression(n) &&
      isPropertyAccessExpression(n.expression) &&
      (changes(n.expression.expression, n.expression.name.text) ||
        (callbackWritesArray(n, sourceFile) && rootedInThis(n.expression.expression)))
    ) {
      found = true;
      return;
    }
    if (isPropertyAccessExpression(n) && changes(n.expression, `get ${n.name.text}`)) {
      found = true;
      return;
    }
    if (
      isCallExpression(n) &&
      n.arguments.some((a, i) => rootedInThis(a) && writesThroughArgument(n, i, sourceFile))
    ) {
      found = true;
      return;
    }
    n.forEachChild(walk);
  };
  walk(body);
  return found;
}

interface MutationTable {
  keys(struct: string): ReadonlySet<string>;
  chainable(struct: string): ReadonlySet<string>;
}

export function mutatingBodiesOfAll(
  classes: readonly { readonly name: string; readonly bodies: readonly ClassBody[] }[],
  byName: ReadonlyMap<string, CollectedStruct>,
): Map<string, Set<string>> {
  const fns = new Map<string, Set<string>>();
  const keys = new Map<string, Set<string>>();
  const chainable = new Map<string, Set<string>>();
  const candidatesOf = new Map<string, ClassBody[]>();
  for (const { name, bodies } of classes) {
    const candidates = bodies.filter(
      (b) => !b.isStatic && b.node.body !== undefined && memberKeyOf(b.node) !== undefined,
    );
    candidatesOf.set(name, candidates);
    fns.set(name, new Set());
    keys.set(name, new Set());
    chainable.set(
      name,
      new Set(
        candidates
          .filter((b) => !b.isSuper && b.accessor === undefined && returnsThis(b.node.body))
          .map((b) => b.member),
      ),
    );
  }
  const none: ReadonlySet<string> = new Set();
  const table: MutationTable = {
    keys: (struct) => keys.get(struct) ?? none,
    chainable: (struct) => chainable.get(struct) ?? none,
  };
  const throughSuper = (b: ClassBody, own: ReadonlySet<string>): boolean => {
    let found = false;
    eachSuperRef(b.node.body!, (ref) => {
      const fn = b.superMethods.get(superKey(ref));
      if (fn !== undefined && own.has(fn)) found = true;
    });
    return found;
  };
  for (;;) {
    let grew = false;
    for (const { name } of classes) {
      const own = fns.get(name)!;
      for (const b of candidatesOf.get(name)!) {
        if (own.has(b.fnName)) continue;
        if (writesThis(b.node.body!, name, table, byName) || throughSuper(b, own)) {
          own.add(b.fnName);
          if (!b.isSuper) keys.get(name)!.add(memberKeyOf(b.node)!);
          grew = true;
        }
      }
    }
    if (!grew) return fns;
  }
}
