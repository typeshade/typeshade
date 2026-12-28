import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import type { CompileTsSourceResult } from '../source-file.js';
import { classOfStruct } from '../context.js';
import { isTaggedBase, typedBeforeTag } from './state.js';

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

const remedyFor = (base: string, kept: string, down: boolean): string =>
  `"${base}" has a tag here because a value typed "${kept}" becomes a "${base}", and a call or a ` +
  `test then asks for its class. Keep that value typed "${kept}" in each place that takes it (a ` +
  `local, a parameter, a result, a field, a list), or pass or store the field that you read in ` +
  `its place.` +
  (down ? '' : ` A function that also takes a "${base}" can be generic: "<T extends ${base}>".`);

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
    const before = typedBeforeTag(sourceFile, base);
    const remedy =
      before === undefined
        ? `Use one concrete class, or a struct with a kind field.`
        : remedyFor(base, classOfStruct(before.from).written, before.down);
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
