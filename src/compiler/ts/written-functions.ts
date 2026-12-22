import type ts from 'typescript';
import type { FuncDecl } from '../../core/ir/nodes.js';
import { THIS_CAPTURE } from './context.js';
import type { CaptureKey } from './file-functions.js';
import { capturedName } from './lower/local-functions/captures.js';
import { classFunctionOf } from './lower/class-methods/model.js';
import { writtenFunctionOf } from './namespaces.js';

export interface WrittenParameter {
  readonly name: string;
  readonly from: 'around' | 'object' | 'parameter';
}

export interface WrittenFunction {
  readonly name: string | undefined;
  readonly params: readonly WrittenParameter[];
}

const byFile = new WeakMap<ts.SourceFile, ReadonlyMap<string, WrittenFunction>>();

const OBJECT: WrittenParameter = { name: 'this', from: 'object' };

function parametersOf(f: FuncDecl, captured: readonly CaptureKey[]): WrittenParameter[] {
  const hasObject = classFunctionOf(f)?.receiver !== undefined;
  return f.params.map((p, i) => {
    const key = captured[i];
    if (key === THIS_CAPTURE || (hasObject && p.name === 'self_')) return OBJECT;
    return key === undefined
      ? { name: p.name, from: 'parameter' }
      : { name: capturedName(key), from: 'around' };
  });
}

export function recordWrittenFunctions(
  sourceFile: ts.SourceFile,
  funcs: FuncDecl[],
  captures: ReadonlyMap<string, readonly CaptureKey[]>,
): FuncDecl[] {
  const written = new Map<string, WrittenFunction>();
  for (const f of funcs) {
    if (f.span === undefined && f.nameSpan === undefined) continue;
    const name =
      classFunctionOf(f)?.shown ??
      writtenFunctionOf(f) ??
      (f.nameSpan === undefined ? undefined : f.name);
    written.set(f.name, { name, params: parametersOf(f, captures.get(f.name) ?? []) });
  }
  byFile.set(sourceFile, written);
  return funcs;
}

export const writtenFunctionsOf = (
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, WrittenFunction> => byFile.get(sourceFile) ?? new Map();
