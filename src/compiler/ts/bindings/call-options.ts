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

export function parseOptions(obj: ts.ObjectLiteralExpression): {
  group?: number;
  binding?: number;
  access?: ts.ObjectLiteralElementLike;
  accessWord?: string;
} {
  const out: {
    group?: number;
    binding?: number;
    access?: ts.ObjectLiteralElementLike;
    accessWord?: string;
  } = {};
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
    const key = prop.name.text;
    if ((key === 'group' || key === 'binding') && ts.isNumericLiteral(prop.initializer)) {
      out[key] = Number(prop.initializer.text);
    }
    if (key === 'access') {
      out.access = prop;
      if (ts.isStringLiteral(prop.initializer)) out.accessWord = prop.initializer.text;
    }
  }
  return out;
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
