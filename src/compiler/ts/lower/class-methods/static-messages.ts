import type ts from 'typescript';
import { structT } from '../../../../core/ir/types.js';
import { classOfStruct, type LoweringScope } from '../../context.js';
import { authorTypeText } from '../../written-context.js';
import { staticMemberNames, unknownNameSentence } from '../../unknown-names.js';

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

export function unknownField(
  name: string,
  member: string,
  fields: readonly string[],
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): string {
  const unknown = `Unknown field "${member}" on ${authorTypeText(structT(name))}.`;
  const holder = [name, ...scope.ancestorsOf(name)]
    .map(classOfStruct)
    .find((c) => !c.inNamespace && staticMemberNames(c.base, sourceFile).includes(member));
  return holder === undefined
    ? unknownNameSentence(unknown, member, [fields])
    : `${unknown} It is static: read it on the class, ${holder.written}.${member}.`;
}
