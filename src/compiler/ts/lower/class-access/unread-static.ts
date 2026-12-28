// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { readsNamespaceMember } from '../../class-names/static-chain.js';
import { nearestStaticOf } from '../../class-names/nearest-static.js';
import { writtenStaticFields } from '../../class-names.js';
import { writtenOwner } from '../../class-names/static-fields.js';
import { genericStaticSentence } from '../../class-names/generic-static.js';
import type { PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { LoweringScope } from '../../context.js';

export const setterAlone = (shown: string, member: string): string =>
  `"${shown}" has a setter and no getter, so there is nothing to read. Declare ` +
  `"get ${member}()" beside the setter.`;

const isAssigned = (owner: string, member: string, sourceFile: SourceFile): boolean =>
  writtenStaticFields(sourceFile).has(`${writtenOwner(owner, sourceFile)}.${member}`);

export function unreadStatic(
  owner: string,
  shown: string,
  access: PropertyAccessExpression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): string | undefined {
  const member = access.name.text;
  if (readsNamespaceMember(access)) return undefined;
  const found = nearestStaticOf(owner, member, scope, sourceFile);
  const kind = found?.kind;
  if (kind === 'setter') return setterAlone(shown, member);
  if (kind === 'getter' && !scope.classOrigins().some((s) => s.decl.name === owner)) {
    return genericStaticSentence(access);
  }
  const module = scope.moduleScopeKind();
  if (module !== undefined && kind === 'member' && isAssigned(found!.owner, member, sourceFile)) {
    return (
      `"${shown}" is a static that the program assigns, and a module ${module} that reads one is ` +
      `not supported yet. Declare the first value as a constant, and use it in both places.`
    );
  }
  return kind === 'getter' && module !== undefined
    ? `"${shown}" is a getter, and a module ${module} has its value before any function runs. ` +
        `Read "${shown}" inside the function that uses it.`
    : undefined;
}
