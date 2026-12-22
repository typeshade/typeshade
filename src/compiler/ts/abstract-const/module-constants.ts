import type ts from 'typescript';
import type { Binding } from '../binding-model.js';
import { resetOverriddenStatics } from './overridden-static.js';

type ModuleConstant = Pick<Binding, 'abstract' | 'untypedInteger'>;

const constantsOf = new WeakMap<ts.SourceFile, Map<string, ModuleConstant>>();

export function recordModuleConstant(
  sourceFile: ts.SourceFile,
  irName: string,
  constant: ModuleConstant,
): ModuleConstant {
  let table = constantsOf.get(sourceFile);
  if (table === undefined) constantsOf.set(sourceFile, (table = new Map()));
  table.set(irName, constant);
  return constant;
}

export function moduleConstant(
  sourceFile: ts.SourceFile | undefined,
  irName: string,
): ModuleConstant {
  return (sourceFile && constantsOf.get(sourceFile)?.get(irName)) ?? {};
}

export function resetModuleConstants(sourceFile: ts.SourceFile): void {
  constantsOf.delete(sourceFile);
  resetOverriddenStatics(sourceFile);
}
