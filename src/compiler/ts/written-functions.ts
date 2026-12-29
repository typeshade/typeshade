import type { Node, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../core/ir/nodes.js';
import { THIS_CAPTURE } from './context.js';
import type { CaptureKey } from './file-functions.js';
import { functionAround } from './lower/closures.js';
import { capturedName } from './lower/local-functions/captures.js';
import { isOuterThis } from './lower/this-owner.js';
import { classFunctionOf } from './lower/class-methods/model.js';
import { writtenFunctionOf } from './namespaces.js';
import { isRenamed, unnumberedName } from './joined-names.js';
import { fileRunTable } from './source-file/run-state.js';
import { SELF } from './receiver-name.js';

export interface WrittenParameter {
  readonly name: string;
  readonly from: 'around' | 'handed' | 'object' | 'parameter';
}

export interface WrittenFunction {
  readonly name: string | undefined;
  readonly params: readonly WrittenParameter[];
}

const byFile = fileRunTable<ReadonlyMap<string, WrittenFunction>>();

const OBJECT: WrittenParameter = { name: 'this', from: 'object' };

function isAround(variable: Node, f: FuncDecl): boolean {
  const owner = functionAround(variable);
  return (
    owner !== undefined &&
    f.span !== undefined &&
    owner.pos <= f.span.start &&
    f.span.start + f.span.length <= owner.end
  );
}

function parametersOf(f: FuncDecl, captured: readonly CaptureKey[]): WrittenParameter[] {
  const hasObject = classFunctionOf(f)?.receiver !== undefined;
  return f.params.map((p, i) => {
    const key = captured[i];
    if (key === THIS_CAPTURE || (hasObject && p.name === SELF)) return OBJECT;
    if (key !== undefined && isOuterThis(key)) return { name: 'this', from: 'around' };
    return key === undefined
      ? { name: p.name, from: 'parameter' }
      : { name: capturedName(key), from: isAround(key, f) ? 'around' : 'handed' };
  });
}

const ownNameOf = (f: FuncDecl): string | undefined =>
  classFunctionOf(f)?.shown.replace(/^ObjectLiteral_\d+\./, '') ?? writtenFunctionOf(f);

export function writtenFnName(sourceFile: SourceFile, f: FuncDecl): string {
  const plain = unnumberedName(sourceFile, f.name);
  if (plain === undefined) return f.name;
  return isRenamed(sourceFile, f.name) ? (ownNameOf(f) ?? plain) : plain;
}

export function recordWrittenFunctions(
  sourceFile: SourceFile,
  funcs: FuncDecl[],
  captures: ReadonlyMap<string, readonly CaptureKey[]>,
): FuncDecl[] {
  const written = new Map<string, WrittenFunction>();
  for (const f of funcs) {
    const shown = writtenFnName(sourceFile, f);
    if (shown !== f.name) (f as { shownName?: string }).shownName = shown;
    if (f.span === undefined && f.nameSpan === undefined) continue;
    const name = ownNameOf(f) ?? (f.nameSpan === undefined ? undefined : shown);
    written.set(f.name, { name, params: parametersOf(f, captures.get(f.name) ?? []) });
  }
  byFile.set(sourceFile, written);
  return funcs;
}

export const writtenFunctionsOf = (sourceFile: SourceFile): ReadonlyMap<string, WrittenFunction> =>
  byFile.get(sourceFile) ?? new Map();
