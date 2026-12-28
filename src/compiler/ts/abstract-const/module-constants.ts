import type { SourceFile } from 'typescript/ast';
import type { Binding } from '../binding-model.js';
import { fileRunTable } from '../source-file/run-state.js';
import { resetOverriddenStatics } from './overridden-static.js';

type ModuleConstant = Pick<Binding, 'abstract' | 'untypedInteger' | 'oneNumber'>;

const constantsOf = fileRunTable<Map<string, ModuleConstant>>();

export function recordModuleConstant(
  sourceFile: SourceFile,
  irName: string,
  constant: ModuleConstant,
): ModuleConstant {
  let table = constantsOf.get(sourceFile);
  if (table === undefined) constantsOf.set(sourceFile, (table = new Map()));
  table.set(irName, constant);
  return constant;
}

export function moduleConstant(sourceFile: SourceFile | undefined, irName: string): ModuleConstant {
  return (sourceFile && constantsOf.get(sourceFile)?.get(irName)) ?? {};
}

export function resetModuleConstants(sourceFile: SourceFile): void {
  constantsOf.delete(sourceFile);
  resetOverriddenStatics(sourceFile);
}
