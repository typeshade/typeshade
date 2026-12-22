import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import type { CompileTsSourceResult } from '../source-file.js';
import { isTaggedBase } from './state.js';

function holdsTag(
  type: ShaderType | undefined,
  result: CompileTsSourceResult,
  sourceFile: SourceFile,
  seen = new Set<string>(),
): string | undefined {
  if (type === undefined) return undefined;
  if (type.kind === 'array') return holdsTag(type.elem, result, sourceFile, seen);
  if (type.kind !== 'struct' || seen.has(type.name)) return undefined;
  seen.add(type.name);
  if (isTaggedBase(sourceFile, type.name)) return type.name;
  const fields = result.structs.find((s) => s.decl.name === type.name)?.decl.fields ?? [];
  for (const f of fields) {
    const hit = holdsTag(f.type, result, sourceFile, seen);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

const hostFacing = (f: FuncDecl): boolean => f.stage !== undefined || f.kernel === true;

export function refuseTaggedHostLayouts(
  sourceFile: SourceFile,
  result: CompileTsSourceResult,
): void {
  const places: { where: string; type: ShaderType | undefined }[] = [
    ...result.bindings.map((b) => ({ where: `the binding "${b.name}"`, type: b.type })),
    ...result.funcs
      .filter(hostFacing)
      .flatMap((f) => [
        ...f.params.map((p) => ({ where: `a parameter of "${f.name}"`, type: p.type })),
        { where: `the result of "${f.name}"`, type: f.ret },
      ]),
  ];
  for (const place of places) {
    const base = holdsTag(place.type, result, sourceFile);
    if (base === undefined) continue;
    const origin = result.structs.find((s) => s.decl.name === base);
    const what =
      origin?.contract !== undefined
        ? `a value of a contract carries a tag and the fields of each class that satisfies it, `
        : `a value of a class with subclasses carries a tag and the fields of each subclass, `;
    const remedy = `Use one concrete class, or a struct with a kind field.`;
    (result.diagnostics as TsCompilerDiagnostic[]).push(
      makeDiagnostic(
        sourceFile,
        origin?.classNode,
        `"${base}" is held by ${place.where}, and ${what}which have no host layout. ${remedy}`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
  }
}
