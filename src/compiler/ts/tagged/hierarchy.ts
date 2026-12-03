import type { CollectedStruct } from '../struct-model.js';

export function hierarchyOf(base: string, structs: readonly CollectedStruct[]): string[] {
  const out = [base];
  const contract = structs.find((x) => x.decl.name === base)?.contract !== undefined;
  for (const s of structs) {
    if (s.spelling !== 'class' || s.decl.name === base) continue;
    if (contract && (s.abstract === true || s.namespace === true)) continue;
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

export const TAG_FIELD = 'typeshade_tag';

export const unionFieldName = (cls: string, field: string): string => `${cls}_${field}`;
