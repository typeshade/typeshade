import type { ReadonlyNode, StructDecl } from './ir/index.js';

export function structFieldValues(
  decl: StructDecl,
  values: Record<string, ReadonlyNode>,
): ReadonlyNode[] {
  return decl.fields.map((field) => {
    const value = values[field.name];
    if (value === undefined)
      throw new Error(`typeshade: '${decl.name}' has no value for field '${field.name}'`);
    return value;
  });
}
