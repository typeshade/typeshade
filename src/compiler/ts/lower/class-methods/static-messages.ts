import ts from 'typescript';
import { structT } from '../../../../core/ir/types.js';
import { classOfStruct, type LoweringScope } from '../../context.js';
import { authorTypeText, sameFile } from '../../written-context.js';
import { staticMemberNames, staticMemberOf, unknownNameSentence } from '../../unknown-names.js';

export function noStaticFunction(
  name: string,
  member: string,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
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

const isPrivate = (member: ts.ClassElement): boolean =>
  (member.name !== undefined && ts.isPrivateIdentifier(member.name)) ||
  (ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Private) !== 0;

export function unknownField(
  read: ts.PropertyAccessExpression,
  name: string,
  fields: readonly string[],
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): string {
  const member = read.name.text;
  const shown = authorTypeText(structT(name));
  const unknown = `Unknown field "${member}" on ${shown}.`;
  for (const cls of [name, ...scope.ancestorsOf(name)].map(classOfStruct)) {
    const declared = staticMemberOf(cls.base, member, sourceFile);
    if (declared === undefined) continue;
    const writes =
      !cls.inNamespace &&
      !isPrivate(declared) &&
      scope.resolve(cls.base) === undefined &&
      sameFile(read, declared);
    return writes
      ? `${unknown} It is static: read it on the class, ${cls.written}.${member}.`
      : `${unknown} It is static, so a value of ${shown} does not have it.`;
  }
  return unknownNameSentence(unknown, member, [fields]);
}
