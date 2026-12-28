import type { SourceFile } from 'typescript/ast';
import { emittedMemberName } from './member-names.js';
import { staticFieldDeclarations } from './static-fields.js';
import { staticConstName } from '../static-const-name.js';

export const staticFieldsByVariable = (sourceFile: SourceFile): ReadonlyMap<string, string> =>
  new Map(
    [...staticFieldDeclarations(sourceFile).keys()].map((field) => {
      const dot = field.indexOf('.');
      return [staticConstName(field.slice(0, dot), emittedMemberName(field.slice(dot + 1))), field];
    }),
  );
