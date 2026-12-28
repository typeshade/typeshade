// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { ClassExpression, ClassLikeDeclaration, Identifier, Node } from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionLike,
  isIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { bodiesOf } from '../../class-names/class-bodies.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { writtenMemberName } from '../../class-names/member-names.js';
import { isStaticRead } from '../../class-names/static-reads.js';
import { isAccessorKind, nearestIn, type FoundStatic } from '../../class-names/static-member.js';
import {
  exportedNames,
  mergedNamespaces,
  namespaceBeside,
  valueDeclaredIn,
} from '../../declared-name.js';
import type { CollectedStruct } from '../../struct-model.js';
import { writtenOwner } from '../../structs/class-wording.js';
import { declarationOf, isValueRead } from '../closures.js';
import type { MemberCollision } from './collected-types.js';

const collision = (at: Node, message: string): MemberCollision => ({ at, message, fnName: '' });

function find(node: Node, wanted: (n: Node) => boolean): Node | undefined {
  return wanted(node) ? node : node.forEachChild((n) => find(n, wanted));
}

function assignedToAccessor(
  shown: string,
  exported: Node,
  above: FoundStatic,
  blocks: readonly Node[],
): string | undefined {
  const base = writtenOwner(above.body);
  const member = shown.slice(shown.indexOf('.') + 1);
  const setter = above.declared.find(isSetAccessorDeclaration);
  const start = `JavaScript assigns the exported "${shown}" to the class`;
  if (setter === undefined) {
    return (
      `${start}, and "${base}" declares "${member}" as a getter with no setter, so it throws a ` +
      `TypeError. Rename one of them.`
    );
  }
  const reads = (n: Node): boolean =>
    isIdentifier(n) && n.text === member && isValueRead(n) && declarationOf(n) === exported;
  const isEffect = (setter.body?.statements.length ?? 0) > 0;
  const isBareRead = isVariableDeclaration(exported) && blocks.some((b) => find(b, reads));
  return isEffect || isBareRead
    ? `${start}, which runs the setter "${member}" of "${base}", and "${member}" then reads its ` +
        `getter. That is not supported yet. Rename one of them.`
    : undefined;
}

export function namespaceCollisions(chain: readonly CollectedStruct[]): MemberCollision[] {
  const cls = chain[0]?.classNode;
  const beside = cls && namespaceBeside(cls);
  if (cls?.name === undefined || beside === undefined) return [];
  const above = chain.flatMap(bodiesOf).slice(1);
  return exportedNames(beside).flatMap((name) => {
    const found = nearestIn(above, name);
    const exported = valueDeclaredIn(beside, name);
    if (found === undefined || exported === undefined || !isAccessorKind(found.kind)) return [];
    const shown = `${cls.name!.text}.${name}`;
    const why = assignedToAccessor(shown, exported, found, mergedNamespaces(beside));
    const at = (exported as { name?: Identifier }).name ?? exported;
    return why === undefined ? [] : [collision(at, why)];
  });
}

function thisReads(node: Node, into: { at: Node; name: string }[]): void {
  if (isFunctionLike(node) && !isArrowFunction(node)) return;
  if (isPropertyAccessExpression(node) && node.expression.kind === SyntaxKind.ThisKeyword) {
    into.push({ at: node, name: node.name.text });
  }
  node.forEachChild((n) => thisReads(n, into));
}

export function mixinThisCollisions(chain: readonly CollectedStruct[]): MemberCollision[] {
  const cls = chain[0]?.classNode;
  const bodies = chain.flatMap(bodiesOf);
  const mixins: readonly ClassExpression[] = chain[0]?.mixins ?? [];
  const nearest = (from: number, name: string): ClassLikeDeclaration | undefined =>
    nearestIn(bodies.slice(from), name)?.body;
  return mixins.flatMap((mixin) =>
    mixin.members.flatMap((m) => {
      if (!isPropertyDeclaration(m) || !isStaticMember(m) || m.initializer === undefined) return [];
      const written = writtenMemberName(m.name);
      if (written === undefined || nearest(0, written) !== mixin) return [];
      if (cls === undefined || !isStaticRead(cls, mixin, written)) return [];
      const reads: { at: Node; name: string }[] = [];
      thisReads(m.initializer, reads);
      return reads.flatMap(({ at, name }) => {
        const over = nearest(0, name);
        if (over === undefined || over === nearest(bodies.indexOf(mixin), name)) return [];
        return [
          collision(
            at,
            `"this.${name}" in a static field of the mixin "${writtenOwner(mixin)}" names the ` +
              `"${name}" of the class that the mixin returns, and "${writtenOwner(over)}" ` +
              `declares one over it. A shader keeps one static of a name here, so reading the ` +
              `one of the mixin is not supported yet. Rename one of them.`,
          ),
        ];
      });
    }),
  );
}
