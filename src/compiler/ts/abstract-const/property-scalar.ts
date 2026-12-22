import ts from 'typescript';
import { identifiersNamed } from './syntax-lookup.js';
import { scalarOfTypeText, writtenTypeText } from './written-syntax.js';

type Scalar = 'f32' | 'i32' | 'u32';
export function propertyScalar(sourceFile: ts.SourceFile, name: string): Scalar | undefined {
  let found: Scalar | undefined;
  for (const id of identifiersNamed(sourceFile, name)) {
    const d = id.parent;
    if (!(ts.isPropertyDeclaration(d) || ts.isPropertySignature(d)) || d.name !== id) continue;
    const written = writtenTypeText(d, sourceFile);
    const s = written === undefined ? undefined : scalarOfTypeText(written);
    if (s === undefined || (found !== undefined && found !== s)) return undefined;
    found = s;
  }
  return found;
}
