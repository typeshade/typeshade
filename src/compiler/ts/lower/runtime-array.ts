// Implements: Rule 12.6 for an array with no size (docs/language-design.md; traced in reqs/).

import type { ts } from '../api/index.js';
import type { StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';

export function runtimeArrayWithin(
  t: ShaderType,
  structByName: (name: string) => StructDecl | undefined,
): { readonly array: ShaderType; readonly field?: string } | undefined {
  if (t.kind === 'array') return t.size === undefined ? { array: t } : undefined;
  if (t.kind !== 'struct') return undefined;
  const last = structByName(t.name)?.fields.at(-1);
  if (last === undefined) return undefined;
  const inner = runtimeArrayWithin(last.type, structByName);
  if (inner === undefined) return undefined;
  return { array: inner.array, field: inner.field ?? last.name };
}

function described(t: ShaderType, within: { array: ShaderType; field?: string }): string {
  const own = authorTypeText(t);
  return within.field === undefined
    ? `${authorTypeText(within.array)}, an array with no size`
    : `${own}, whose field "${within.field}" is ${authorTypeText(within.array)}, an array with no size`;
}

const notYet = (place: string): string =>
  `${place} that holds an array with no size is not supported yet`;

export function refuseRuntimeArraySignature(
  t: ShaderType | undefined,
  what: { readonly kind: 'parameter'; readonly name: string } | { readonly kind: 'result' },
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structByName: (name: string) => StructDecl | undefined,
): boolean {
  if (t === undefined) return false;
  const within = runtimeArrayWithin(t, structByName);
  if (within === undefined) return false;
  const message =
    what.kind === 'parameter'
      ? `Parameter "${what.name}" is ${described(t, within)}. ${notYet('A parameter')}. Give it a size, array<${authorTypeText(elemOf(within.array))}, N>, or read the binding by its name inside the function instead.`
      : `This function returns ${described(t, within)}. ${notYet('A result')}. Read the binding by its name where the value is needed.`;
  push(diagnostics, sourceFile, node, message, TS_CODES.FUNCTION_SHAPE);
  return true;
}

export function refuseRuntimeArrayLocal(
  t: ShaderType | undefined,
  name: string,
  from: string | undefined,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structByName: (name: string) => StructDecl | undefined,
  count?: number,
): boolean {
  if (t === undefined) return false;
  const within = runtimeArrayWithin(t, structByName);
  if (within === undefined) return false;
  const message =
    from === undefined
      ? `"${name}" would be ${described(t, within)}. ${notYet('A local')}. Give the array a size: array<${authorTypeText(elemOf(within.array))}, ${count ?? 'N'}>.`
      : `"${name}" would copy "${from}", which is ${described(t, within)}. ${notYet('A local')}. Read "${from}" by its name instead.`;
  push(diagnostics, sourceFile, node, message, TS_CODES.UNSUPPORTED);
  return true;
}

const elemOf = (t: ShaderType): ShaderType => (t.kind === 'array' ? t.elem : t);

function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}
