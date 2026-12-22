import { isPropertyDeclaration, isPropertySignatureDeclaration } from 'typescript/ast/is';
import type { SourceFile } from 'typescript/ast';
import { identifiersNamed } from './syntax-lookup.js';
import { scalarOfTypeText, writtenTypeText } from './written-syntax.js';

type Scalar = 'f32' | 'i32' | 'u32';
export function propertyScalar(sourceFile: SourceFile, name: string): Scalar | undefined {
  let found: Scalar | undefined;
  for (const id of identifiersNamed(sourceFile, name)) {
    const d = id.parent;
    if (!(isPropertyDeclaration(d) || isPropertySignatureDeclaration(d)) || d.name !== id) continue;
    const written = writtenTypeText(d, sourceFile);
    const s = written === undefined ? undefined : scalarOfTypeText(written);
    if (s === undefined || (found !== undefined && found !== s)) return undefined;
    found = s;
  }
  return found;
}
