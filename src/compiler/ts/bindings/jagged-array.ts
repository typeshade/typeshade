import type { Node, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import type { StructLookup } from '../optional.js';
import { TS_CODES } from '../codes.js';

function jaggedWithin(
  t: ShaderType | undefined,
  structs: StructLookup,
  seen: Set<string> = new Set(),
): { readonly holder: ShaderType; readonly row: ShaderType; readonly path: string } | undefined {
  if (t === undefined) return undefined;
  if (t.kind === 'array') {
    if (t.elem.kind === 'array' && t.elem.size === undefined)
      return { holder: t, row: t.elem, path: '[i]' };
    const w = jaggedWithin(t.elem, structs, seen);
    return w === undefined ? undefined : { ...w, path: `[i]${w.path}` };
  }
  if (t.kind === 'struct') {
    if (seen.has(t.name)) return undefined;
    seen.add(t.name);
    for (const f of structs(t.name)?.fields ?? []) {
      const w = jaggedWithin(f.type, structs, seen);
      if (w !== undefined) return { ...w, path: `.${f.name}${w.path}` };
    }
  }
  return undefined;
}

export function refuseJaggedArray(
  type: ShaderType | undefined,
  node: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: StructLookup,
): boolean {
  const within = jaggedWithin(type, structs);
  if (within === undefined || type === undefined) return false;
  const row = within.row.kind === 'array' ? within.row.elem : within.row;
  const field = within.path.replace(/\[i\]$/, '').replace(/^\./, '');
  const subject =
    field === ''
      ? `"${authorTypeText(type)}" is`
      : `"${authorTypeText(type)}" holds "${field}: ${authorTypeText(within.holder)}",`;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      `${subject} a list of lists of no fixed length, and an array's element has a fixed size ` +
        `(WGSL). Hold the rows flat: the values in one array<${authorTypeText(row)}> and each ` +
        `row's first index in an array<u32> of offsets, read as "values[offsets[r] + k]".`,
      TS_CODES.UNKNOWN_TYPE,
    ),
  );
  return true;
}
