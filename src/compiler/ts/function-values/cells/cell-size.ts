// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { StructDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { isHandle } from '../../../../core/passes/caller-memory.js';
import { typeLayout } from '../../../../core/reflect/layout.js';
import { optionalDeclOf, optionalInner } from '../../optional/registry.js';

export class Declarations extends Map<string, StructDecl> {
  override get(name: string): StructDecl | undefined {
    return super.get(name) ?? optionalDeclOf(name);
  }
}

function hasValue(type: ShaderType, structs: ReadonlyMap<string, StructDecl>): boolean {
  if (type.kind === 'array') return hasValue(type.elem, structs);
  if (type.kind !== 'struct') return !isHandle(type);
  return structs.get(type.name)!.fields.some((f) => hasValue(f.type, structs));
}

class ValueFields extends Map<string, StructDecl> {
  constructor(private readonly whole: ReadonlyMap<string, StructDecl>) {
    super();
  }

  override get(name: string): StructDecl | undefined {
    const decl = this.whole.get(name);
    return decl && { ...decl, fields: decl.fields.filter((f) => hasValue(f.type, this.whole)) };
  }
}

function isCollected(type: ShaderType, structs: ReadonlyMap<string, StructDecl>): boolean {
  if (type.kind === 'array') return isCollected(type.elem, structs);
  if (type.kind !== 'struct') return true;
  const fields = structs.get(type.name)?.fields;
  return fields !== undefined && fields.every((f) => isCollected(f.type, structs));
}

export function cellBytes(type: ShaderType, structs: ReadonlyMap<string, StructDecl>): number {
  const inner = optionalInner(type);
  if (inner !== undefined) return cellBytes(inner, structs) + 16;
  if (!isCollected(type, structs)) return 0;
  if (!hasValue(type, structs)) return 0;
  const { size, align } = typeLayout(type, 'std430', new ValueFields(structs));
  return Math.ceil(size / align) * align;
}
