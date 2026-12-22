import type { SourceFile } from 'typescript/ast';
import type { Binding } from './binding-model.js';
import { authorTypeText } from './written-context.js';
import { fileRunTable } from './source-file/run-state.js';

const CALL_FORM_BINDINGS = fileRunTable<Map<string, string>>();

export function recordCallFormBinding(
  sourceFile: SourceFile,
  name: string,
  argsText: string,
): void {
  const found = CALL_FORM_BINDINGS.get(sourceFile);
  if (found) found.set(name, argsText);
  else CALL_FORM_BINDINGS.set(sourceFile, new Map([[name, argsText]]));
}

const RECOVERED_BINDINGS = fileRunTable<Set<string>>();

export function recordRecoveredBinding(sourceFile: SourceFile, name: string): void {
  const found = RECOVERED_BINDINGS.get(sourceFile);
  if (found) found.add(name);
  else RECOVERED_BINDINGS.set(sourceFile, new Set([name]));
}

export function isRecoveredBinding(sourceFile: SourceFile, name: string): boolean {
  return RECOVERED_BINDINGS.get(sourceFile)?.has(name) ?? false;
}

let recoveredUsesDropped = 0;

export function dropsRecoveredUse(sourceFile: SourceFile, binding: Binding): boolean {
  if (binding.kind !== 'binding' || !isRecoveredBinding(sourceFile, binding.name)) return false;
  recoveredUsesDropped++;
  return true;
}

export function recoveredUsesDroppedSoFar(): number {
  return recoveredUsesDropped;
}

export function writableRemedy(binding: Binding, sourceFile?: SourceFile): string {
  if (binding.kind !== 'binding' || binding.space !== 'storage') return '';
  if (sourceFile && isRecoveredBinding(sourceFile, binding.name)) return '';
  const type = `storage<${authorTypeText(binding.type)}, \"read_write\">`;
  const args = sourceFile && CALL_FORM_BINDINGS.get(sourceFile)?.get(binding.name);
  const line =
    args !== undefined
      ? `const ${binding.name} = ${type}${args}`
      : `declare const ${binding.name}: ${type}`;
  return ` Write "${line}" to write to it.`;
}
