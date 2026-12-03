import type ts from 'typescript';

const known = new WeakMap<ts.SourceFile, Map<string, Set<string>>>();
const wanted = new WeakMap<ts.SourceFile, Map<string, Set<string>>>();

function membersIn(
  table: WeakMap<ts.SourceFile, Map<string, Set<string>>>,
  sourceFile: ts.SourceFile,
  structName: string,
): Set<string> {
  const byStruct = table.get(sourceFile) ?? new Map<string, Set<string>>();
  table.set(sourceFile, byStruct);
  const names = byStruct.get(structName) ?? new Set<string>();
  byStruct.set(structName, names);
  return names;
}

export const functionValueMembers = (
  sourceFile: ts.SourceFile,
  structName: string,
): readonly string[] => [...membersIn(known, sourceFile, structName)].sort();

export function wantFunctionValue(
  sourceFile: ts.SourceFile,
  structName: string,
  functionName: string,
): void {
  if (membersIn(known, sourceFile, structName).has(functionName)) return;
  membersIn(wanted, sourceFile, structName).add(functionName);
}

export function settleFunctionValues(sourceFile: ts.SourceFile): boolean {
  const byStruct = wanted.get(sourceFile);
  wanted.delete(sourceFile);
  let changed = false;
  for (const [structName, names] of byStruct ?? []) {
    const members = membersIn(known, sourceFile, structName);
    for (const n of names) {
      if (!members.has(n)) changed = true;
      members.add(n);
    }
  }
  return changed;
}

export function functionValueTag(
  sourceFile: ts.SourceFile,
  structName: string,
  functionName: string,
): number {
  return Math.max(0, functionValueMembers(sourceFile, structName).indexOf(functionName));
}
