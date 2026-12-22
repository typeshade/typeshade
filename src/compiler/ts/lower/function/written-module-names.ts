import type { LoweringScope } from '../../context.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import { holdsFunction } from '../../class-names/method-shape.js';
import { staticFieldDeclarations } from '../../class-names/static-fields.js';
import type { KernelNames } from '../../kernel-loops.js';
import { writtenConstNames } from '../../module-names.js';
import { writtenFunctionOf } from '../../namespaces.js';
import { staticConstName } from '../../static-const-name.js';
import type { SourceFile } from 'typescript/ast';
import { classFunctionOf } from '../class-methods/model.js';

export function writtenModuleNames(
  scope: LoweringScope,
  sourceFile: SourceFile,
): Pick<KernelNames, 'values' | 'functions'> {
  const functions = new Map<string, string>();
  const values = new Map<string, string>();
  for (const [emitted, decl] of scope.calleeTable()) {
    const written = classFunctionOf(decl)?.shown ?? writtenFunctionOf(decl);
    if (written !== undefined && written !== emitted) functions.set(emitted, written);
  }
  for (const [field, decl] of staticFieldDeclarations(sourceFile)) {
    if (holdsFunction(decl)) continue;
    const dot = field.indexOf('.');
    const member = emittedMemberName(field.slice(dot + 1));
    const name = staticConstName(field.slice(0, dot), member);
    values.set(scope.resolveModuleValue(name)?.irName ?? name, field);
  }
  for (const [emitted, written] of writtenConstNames(sourceFile)) values.set(emitted, written);
  return { values, functions };
}
