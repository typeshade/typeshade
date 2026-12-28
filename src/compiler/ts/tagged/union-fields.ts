import type { SourceFile } from 'typescript/ast';
import { u32T } from '../../../core/ir/types.js';
import type { CollectedStruct } from '../struct-model.js';
import { hierarchyOf, TAG_FIELD, unionFieldName, type UnionField } from './hierarchy.js';
import { isTaggedBase } from './state.js';

export function withTaggedUnions(
  structs: readonly CollectedStruct[],
  sourceFile: SourceFile,
): CollectedStruct[] {
  return structs.map((s) => {
    if (!isTaggedBase(sourceFile, s.decl.name)) return s;
    const own = new Set(s.decl.fields.map((f) => f.name));
    const taken = new Set([...own, TAG_FIELD]);
    const unionFields: UnionField[] = [];
    const extras = hierarchyOf(s.decl.name, structs)
      .slice(1)
      .flatMap((cls) =>
        (structs.find((x) => x.decl.name === cls)?.decl.fields ?? [])
          .filter((f) => !own.has(f.name))
          .map((f) => {
            const name = unionFieldName(cls, f.name, taken);
            taken.add(name);
            unionFields.push({ name, cls, field: f.name });
            return { ...f, name };
          }),
      );
    const tag = { name: TAG_FIELD, type: u32T };
    return { ...s, unionFields, decl: { ...s.decl, fields: [...s.decl.fields, tag, ...extras] } };
  });
}
