import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { authorTypeText } from '../../written-context.js';

export function argumentMismatch(
  want: ShaderType,
  got: ShaderType,
  position: number,
  shown: string,
  scope: LoweringScope,
): string {
  const nth = `Argument ${position} of "${shown}"`;
  const note = scope.inheritanceNote(want, got);
  return note === '' && want.kind === 'struct' && got.kind === 'struct'
    ? `${nth} is ${authorTypeText(got)}, and "${shown}" takes ${authorTypeText(want)}. ` +
        `A struct is its own type whatever its fields, so pass a value of type ` +
        `${authorTypeText(want)}.`
    : `${nth} type mismatch.${note}`;
}

export const isOfClassBelow = (want: ShaderType, got: ShaderType, scope: LoweringScope): boolean =>
  want.kind === 'struct' && got.kind === 'struct' && scope.extendsStruct(got.name, want.name);
