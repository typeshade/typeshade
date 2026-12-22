import ts from 'typescript';
import { isStorageBufferAccess } from './storage-access-mode.js';

export function callArgsText(
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
  keptOptions: string | undefined,
): string {
  if (keptOptions !== undefined) return keptOptions === '' ? '()' : `({ ${keptOptions} })`;
  return `(${call.arguments.map((a) => a.getText(sourceFile)).join(', ')})`;
}

export function accessOption(obj: ts.ObjectLiteralExpression): {
  readonly access?: ts.ObjectLiteralElementLike;
  readonly accessWord?: string;
} {
  const prop = obj.properties
    .filter(ts.isPropertyAssignment)
    .find((p) => ts.isIdentifier(p.name) && p.name.text === 'access');
  if (prop === undefined) return {};
  return ts.isStringLiteral(prop.initializer)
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
