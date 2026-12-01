import { type ShaderType } from '../../../../core/ir/types.js';

export const isComposite = (t: ShaderType): boolean =>
  t.kind === 'struct' || t.kind === 'array' || t.kind === 'vec' || t.kind === 'mat';

export function constCopyWrite(name: string, type: ShaderType): string {
  if (type.kind !== 'struct' && type.kind !== 'array') {
    return (
      `"${name}" is a const, and a write to a component of it changes it. Declare it with let ` +
      `to write it.`
    );
  }
  return (
    `"${name}" is a const that may name an object something else holds, and "${name}" is ` +
    `written. One object under two names is not supported yet here (change 0142, stage 2): a ` +
    `copy would not show the write. Write through the name that holds the object.`
  );
}
