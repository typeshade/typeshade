import type { SourceFile } from 'typescript/ast';
import { staticFieldDeclarations } from './static-fields.js';
import { constantNamesWritten } from '../joined-names/constants.js';

export const staticFieldsByVariable = (sourceFile: SourceFile): ReadonlyMap<string, string> =>
  new Map(
    [...staticFieldDeclarations(sourceFile).keys()].flatMap((field) =>
      constantNamesWritten(sourceFile, field).map((name) => [name, field] as const),
    ),
  );
