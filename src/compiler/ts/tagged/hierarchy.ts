import type { StructDecl } from '../../../core/ir/nodes.js';
import type { CollectedStruct } from '../struct-model.js';

export function familyOf(base: string, structs: readonly CollectedStruct[]): string[] {
  const out = [base];
  const contract = structs.find((x) => x.decl.name === base)?.contract !== undefined;
  for (const s of structs) {
    if (s.spelling !== 'class' || s.decl.name === base) continue;
    if (contract && s.namespace === true) continue;
    const seen = new Set<string>();
    const queue = [...(s.bases ?? [])];
    while (queue.length > 0) {
      const next = queue.shift()!;
      if (seen.has(next)) continue;
      seen.add(next);
      if (next === base) {
        out.push(s.decl.name);
        break;
      }
      queue.push(...(structs.find((x) => x.decl.name === next)?.bases ?? []));
    }
  }
  return out;
}

export function hierarchyOf(base: string, structs: readonly CollectedStruct[]): string[] {
  return familyOf(base, structs).filter(
    (name) => name === base || structs.find((s) => s.decl.name === name)?.abstract !== true,
  );
}

export const TAG_FIELD = 'typeshade_tag';

export interface UnionField {
  readonly name: string;
  readonly cls: string;
  readonly field: string;
}

export function unionFieldName(cls: string, field: string, taken: ReadonlySet<string>): string {
  const plain = `${cls}_${field}`;
  let name = plain;
  for (let n = 1; taken.has(name); n++) name = `${plain}_${String(n)}`;
  return name;
}

export function declaredFieldsOf(struct: CollectedStruct): StructDecl['fields'] {
  const added = new Set(struct.unionFields?.map((u) => u.name));
  return struct.unionFields === undefined
    ? struct.decl.fields
    : struct.decl.fields.filter((f) => f.name !== TAG_FIELD && !added.has(f.name));
}
