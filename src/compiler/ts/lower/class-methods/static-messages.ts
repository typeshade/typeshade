import { ModifierFlags } from 'typescript/ast';
import type {
  ClassElement,
  Node,
  PropertyAccessExpression,
  SourceFile,
  Statement,
} from 'typescript/ast';
import {
  isBlock,
  isCaseBlock,
  isIdentifier,
  isMethodDeclaration,
  isModuleDeclaration,
  isPrivateIdentifier,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import { superReplacedKey } from './model.js';
import { structT } from '../../../../core/ir/types.js';
import { declaredName, namespaceMember } from '../../namespaces.js';
import { isCodeSignature } from '../../syntax/code-signature.js';
import { declaredNameOf } from '../../syntax/declared-name.js';
import { classOfStruct, type LoweringScope } from '../../context.js';
import { authorTypeText, sameFile } from '../../written-context.js';
import { staticMemberNames, staticMembersOf, unknownNameSentence } from '../../unknown-names.js';

export function replacedStaticText(member: string, scope: LoweringScope): string | undefined {
  const mixin = scope.superMethods()?.get(superReplacedKey(member));
  return mixin === undefined
    ? undefined
    : `"super.${member}" names the static "${member}" of the mixin "${mixin}", and a declaration ` +
        `over the mixin replaces it. A shader keeps one static of a name here, so there is no ` +
        `value of the mixin to reach. Rename one of them.`;
}

export function noStaticFunction(
  name: string,
  member: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): string {
  return unknownNameSentence(`"${name}" has no static function "${member}".`, member, [
    [name, ...scope.ancestorsOf(name)].flatMap((c) => staticMemberNames(c, sourceFile)),
  ]);
}

export function staticOnValue(name: string, member: string): string {
  const cls = classOfStruct(name);
  const shown = `"${cls.written}.${member}"`;
  return cls.inNamespace
    ? `${shown} is static, so a value of ${cls.written} does not have it.`
    : `${shown} is static; call it on the class: ${cls.written}.${member}(...).`;
}

const HIDDEN = ModifierFlags.Private | ModifierFlags.Protected;

function readable(member: ClassElement): boolean {
  const name = declaredNameOf(member);
  return (
    !isSetAccessorDeclaration(member) &&
    !(name !== undefined && isPrivateIdentifier(name)) &&
    !(isMethodDeclaration(member) && member.typeParameters !== undefined) &&
    (getCombinedModifierFlags(member) & HIDDEN) === 0
  );
}

const statementsIn = (scope: Node): readonly Statement[] =>
  isBlock(scope)
    ? scope.statements
    : isCaseBlock(scope)
      ? scope.clauses.flatMap((clause) => [...clause.statements])
      : [];

const takes = (scope: Node, name: string): boolean =>
  isCodeSignature(scope) &&
  scope.parameters.some((p) => isIdentifier(p.name) && p.name.text === name);

function shadowed(read: Node, name: string): boolean {
  for (let at: Node | undefined = read.parent; at !== undefined; at = at.parent) {
    if (statementsIn(at).some((st) => declaredName(st, name) !== undefined)) return true;
    if (takes(at, name)) return true;
    if (isModuleDeclaration(at) && namespaceMember(at, name, read) !== undefined) return true;
  }
  return false;
}

export function unknownField(
  read: PropertyAccessExpression,
  name: string,
  fields: readonly string[],
  scope: LoweringScope,
  sourceFile: SourceFile,
): string {
  const member = read.name.text;
  const shown = authorTypeText(structT(name));
  const unknown = `Unknown field "${member}" on ${shown}.`;
  for (const cls of [name, ...scope.ancestorsOf(name)].map(classOfStruct)) {
    const declared = staticMembersOf(cls.base, member, sourceFile);
    if (declared.length === 0) continue;
    const writes =
      !cls.inNamespace &&
      declared.some(readable) &&
      scope.resolve(cls.base) === undefined &&
      !shadowed(read, cls.base) &&
      sameFile(read, declared[0]!);
    return writes
      ? `${unknown} It is static: read it on the class, ${cls.written}.${member}.`
      : `${unknown} It is static, so a value of ${shown} does not have it.`;
  }
  return unknownNameSentence(unknown, member, [fields]);
}
