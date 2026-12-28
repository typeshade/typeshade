// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { ClassDeclaration, ClassLikeDeclaration, PropertyDeclaration } from 'typescript/ast';
import { isClassDeclaration, isPropertyDeclaration } from 'typescript/ast/is';
import { isStaticMember } from './member-modifiers.js';
import { writtenMemberName } from './member-names.js';
import { classHolding, staticBodies } from './static-chain.js';
import { nearestIn } from './static-member.js';
import { isStaticRead } from './static-reads.js';

export function staticFieldsOf(cls: ClassDeclaration): readonly PropertyDeclaration[] {
  const bodies = staticBodies(cls);
  const isKept = (body: ClassLikeDeclaration, m: PropertyDeclaration): boolean => {
    if (isClassDeclaration(body)) return true;
    const written = writtenMemberName(m.name);
    return (
      written !== undefined &&
      nearestIn(bodies, written)?.body === body &&
      isStaticRead(cls, body, written)
    );
  };
  return bodies
    .filter((body) => classHolding(bodies, body) === cls)
    .map((body) =>
      body.members.filter(
        (m): m is PropertyDeclaration =>
          isPropertyDeclaration(m) && isStaticMember(m) && isKept(body, m),
      ),
    )
    .reverse()
    .flat();
}
