import type { ShaderType } from '../../../core/ir/types.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import type { StructLookup } from '../optional.js';
import type { Node, SourceFile } from 'typescript/ast';

export function holdsAtomic(
  type: ShaderType,
  structs: StructLookup,
  seen: Set<string> = new Set(),
  wideOnly = false,
): boolean {
  if (type.kind === 'atomic') return !wideOnly || type.elem === 'vec2u';
  if (type.kind === 'array') return holdsAtomic(type.elem, structs, seen, wideOnly);
  if (type.kind !== 'struct' || seen.has(type.name)) return false;
  seen.add(type.name);
  return (structs(type.name)?.fields ?? []).some((field) =>
    holdsAtomic(field.type, structs, seen, wideOnly),
  );
}

export const wideAtomicInWorkgroup = (
  sourceFile: SourceFile,
  node: Node,
  name: string,
  shown: string,
) =>
  makeDiagnostic(
    sourceFile,
    node,
    `"${name}" cannot be ${shown}: an atomic<vec2u> lives in storage memory only ` +
      `(WGSL's atomic_vec2u_min_max admits it in a storage buffer, not in workgroup memory).`,
    TS_CODES.UNSUPPORTED,
  );
