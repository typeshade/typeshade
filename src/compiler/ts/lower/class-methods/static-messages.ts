import type { SourceFile } from 'typescript/ast';
import { classOfStruct, type LoweringScope } from '../../context.js';
import { staticMemberNames, unknownNameSentence } from '../../unknown-names.js';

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
