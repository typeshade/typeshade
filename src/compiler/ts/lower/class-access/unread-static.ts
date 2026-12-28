// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { readsNamespaceMember } from '../../class-names/static-chain.js';
import { nearestStaticOf } from '../../class-names/nearest-static.js';
import { genericStaticSentence } from '../../class-names/generic-static.js';
import type { PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { LoweringScope } from '../../context.js';

export const setterAlone = (shown: string, member: string): string =>
  `"${shown}" has a setter and no getter, so there is nothing to read. Declare ` +
  `"get ${member}()" beside the setter.`;

export function unreadStatic(
  owner: string,
  shown: string,
  access: PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): string | undefined {
  const member = access.name.text;
  if (readsNamespaceMember(access)) return undefined;
  const kind = nearestStaticOf(owner, member, scope, sourceFile)?.kind;
  if (kind === 'setter') return setterAlone(shown, member);
  if (kind === 'getter' && !scope.classOrigins().some((s) => s.decl.name === owner)) {
    return genericStaticSentence(access);
  }
  const module = scope.moduleScopeKind();
  return kind === 'getter' && module !== undefined
    ? `"${shown}" is a getter, and a module ${module} has its value before any function runs. ` +
        `Read "${shown}" inside the function that uses it.`
    : undefined;
}
