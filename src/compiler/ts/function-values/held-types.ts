// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import type { Expr, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { isHandle } from '../../../core/passes/caller-memory.js';
import { optionalInner } from '../optional/registry.js';
import { isFunctionValue } from './registry.js';
import { heldSlotTypes } from './state.js';

type StructByName = (name: string) => StructDecl | undefined;

function reaches(
  type: ShaderType,
  isWanted: (t: ShaderType) => boolean,
  sourceFile: SourceFile,
  structByName: StructByName,
): boolean {
  const seen = new Set<string>();
  const found = (t: ShaderType): boolean => {
    if (isWanted(t)) return true;
    if (t.kind === 'array') return found(t.elem);
    if (t.kind !== 'struct' || seen.has(t.name)) return false;
    seen.add(t.name);
    const present = optionalInner(t);
    if (present !== undefined) return found(present);
    const inner = isFunctionValue(t)
      ? heldSlotTypes(sourceFile, t.name)
      : (structByName(t.name)?.fields.map((f) => f.type) ?? []);
    return inner.some(found);
  };
  return found(type);
}

export const holdsResource = (
  type: ShaderType,
  sourceFile: SourceFile,
  structByName: StructByName,
): boolean => reaches(type, isHandle, sourceFile, structByName);

export const holdsItself = (
  captured: readonly Expr[],
  target: string,
  sourceFile: SourceFile,
  structByName: StructByName,
): boolean =>
  captured.some((c) =>
    reaches(c.type, (t) => t.kind === 'struct' && t.name === target, sourceFile, structByName),
  );
