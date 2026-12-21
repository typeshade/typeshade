import type { SourceFile } from 'typescript/ast';
import type { StructField } from '../../../core/ir/nodes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import type { DeclaredSymbolSink } from '../symbols.js';
import type { CollectedStruct, ContractMethod } from '../struct-model.js';
import { shapeAmbiguitiesOf, shapeUsesOf, shownShape, writtenShape } from '../type-map/shapes.js';
import { collectStructs as collectNamedStructs } from '../structs.js';
import { signatureFields } from './field-shapes.js';

export { emittedStructDecls } from '../structs.js';

export function collectStructs(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
): CollectedStruct[] {
  const plain: CollectedStruct[] = [];
  const named = collectNamedStructs(sourceFile, diagnostics, symbols, (declared) => {
    const contracts: CollectedStruct[] = [];
    for (const shape of shapesOf(sourceFile, diagnostics, declared))
      (shape.contract === undefined ? plain : contracts).push(shape);
    return contracts;
  });
  for (const { literal, candidates } of shapeAmbiguitiesOf(sourceFile)) {
    const names = candidates.map((n) => `"${n}"`);
    const both = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        literal,
        `The object type ${writtenShape(literal, sourceFile)} has the fields of ${both}, and nothing here says which one it is. Choosing between structs of one field set is not supported yet (change 0165). Write the name of the struct you mean.`,
        TS_CODES.UNSUPPORTED,
      ),
    );
  }
  return [...plain, ...named];
}

function shapesOf(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  held: ReadonlySet<string>,
): CollectedStruct[] {
  const shapes: CollectedStruct[] = [];
  for (const { name, members } of shapeUsesOf(sourceFile)) {
    if (held.has(name)) continue;
    const own: TsCompilerDiagnostic[] = [];
    const contract: ContractMethod[] = [];
    const fields: StructField[] = signatureFields(
      members,
      name,
      sourceFile,
      own,
      undefined,
      new Set(),
      contract,
    );
    const shown = shownShape(name) ?? name;
    diagnostics.push(...own.map((d) => ({ ...d, message: d.message.split(name).join(shown) })));
    if (fields.length === 0 && contract.length === 0) continue;
    shapes.push({
      decl: { name, fields },
      packing: 'wgsl',
      spelling: 'type',
      ...(contract.length > 0 ? { contract } : {}),
    });
  }
  return shapes;
}
