import type {
  CallExpression,
  ObjectLiteralElementLike,
  ObjectLiteralExpression,
  SourceFile,
} from 'typescript/ast';
import { isIdentifier, isPropertyAssignment, isStringLiteral } from 'typescript/ast/is';
import { isStorageBufferAccess } from './storage-access-mode.js';

export function callArgsText(
  call: CallExpression,
  sourceFile: SourceFile,
  keptOptions: string | undefined,
): string {
  if (keptOptions !== undefined) return keptOptions === '' ? '()' : `({ ${keptOptions} })`;
  return `(${call.arguments.map((a) => a.getText(sourceFile)).join(', ')})`;
}

export function accessOption(obj: ObjectLiteralExpression): {
  readonly access?: ObjectLiteralElementLike;
  readonly accessWord?: string;
} {
  const prop = obj.properties
    .filter(isPropertyAssignment)
    .find((p) => (isIdentifier(p.name) || isStringLiteral(p.name)) && p.name.text === 'access');
  if (prop === undefined) return {};
  return isStringLiteral(prop.initializer)
    ? { access: prop, accessWord: prop.initializer.text }
    : { access: prop };
}

export function accessOptionGoneText(
  kind: string,
  name: string,
  typeText: string,
  keptOptions: string,
  accessWord: string | undefined,
): string {
  const args = keptOptions === '' ? '' : `{ ${keptOptions} }`;
  const word =
    accessWord !== undefined && isStorageBufferAccess(accessWord) ? accessWord : 'read_write';
  return kind === 'storage'
    ? `The { access } option is gone: a storage binding's access mode is its second ` +
        `type argument. Write "const ${name} = storage<${typeText}, "${word}">(${args})".`
    : `The { access } option is gone, and a uniform buffer is read-only: it has no ` +
        `access mode to ask for. Write "const ${name} = uniform<${typeText}>(${args})".`;
}
