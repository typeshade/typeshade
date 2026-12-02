import type ts from 'typescript';
import type { StructField } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { DeclaredSymbolSink } from '../symbols.js';
import type { CollectedStruct } from '../struct-model.js';
import { shapeUsesOf, shownShape } from '../type-map/shapes.js';
import { collectStructs as collectNamedStructs } from '../structs.js';
import { signatureFields } from './field-shapes.js';

export { emittedStructDecls } from '../structs.js';

export function collectStructs(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
): CollectedStruct[] {
  const named = collectNamedStructs(sourceFile, diagnostics, symbols);
  const shapes: CollectedStruct[] = [];
  const held = new Set(named.map((s) => s.decl.name));
  for (const { name, members } of shapeUsesOf(sourceFile)) {
    if (held.has(name)) continue;
    const own: TsCompilerDiagnostic[] = [];
    const fields: StructField[] = signatureFields(
      members,
      name,
      sourceFile,
      own,
      undefined,
      new Set(),
    );
    const shown = shownShape(name) ?? name;
    diagnostics.push(...own.map((d) => ({ ...d, message: d.message.split(name).join(shown) })));
    if (fields.length === 0) continue;
    shapes.push({ decl: { name, fields }, packing: 'wgsl', spelling: 'type' });
  }
  return [...shapes, ...named];
}
