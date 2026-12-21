import type { SourceFile, TypeNode } from 'typescript/ast';
import { isLiteralTypeNode, isStringLiteral } from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { inferredStorageAccess } from '../storage-access.js';

// Why: WGSL gives a storage buffer read and read_write only; `write` is a storage texture's.
export const STORAGE_BUFFER_ACCESS = ['read', 'read_write'] as const;

export type StorageBufferAccess = (typeof STORAGE_BUFFER_ACCESS)[number];

export function readStorageAccess(
  accessArg: TypeNode | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  name: string,
): StorageBufferAccess {
  if (accessArg === undefined) return inferredStorageAccess(sourceFile, name);
  const written =
    isLiteralTypeNode(accessArg) && isStringLiteral(accessArg.literal)
      ? accessArg.literal.text
      : undefined;
  if (written !== undefined && isStorageBufferAccess(written)) return written;
  const got = accessArg.getText(sourceFile);
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      accessArg,
      `storage<T, Access> Access is ${STORAGE_BUFFER_ACCESS.map((w) => `"${w}"`).join(' or ')}; ` +
        `got ${got}.` +
        (written === 'write'
          ? ` A storage BUFFER has no write-only mode; that is a storage texture's, ` +
            `texture_storage_2d<Format, "write">.`
          : ''),
      TS_CODES.UNKNOWN_TYPE,
    ),
  );
  return 'read_write';
}

export function isStorageBufferAccess(word: string): word is StorageBufferAccess {
  return (STORAGE_BUFFER_ACCESS as readonly string[]).includes(word);
}
