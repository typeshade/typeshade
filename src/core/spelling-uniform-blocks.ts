import type { ModuleDecl, ShaderType } from './ir/index.js';
import { freshSpelling } from './passes/variable-names.js';

export interface UniformBlockSpelling {
  readonly block: string;
  readonly member: string;
}

function isBareBlockElem(type: ShaderType): boolean {
  return (
    (type.kind === 'vec' && type.elem !== 'bool') ||
    (type.kind === 'mat' && (type.elem === 'f64' || isBareBlockType(type))) ||
    type.kind === 'vec64' ||
    type.kind === 'struct'
  );
}

export function isBareBlockType(type: ShaderType): boolean {
  return (
    (type.kind === 'scalar' && type.scalar !== 'bool') ||
    (type.kind === 'vec' && type.elem !== 'bool') ||
    (type.kind === 'mat' && type.elem === 'f32' && type.rows !== 2) ||
    (type.kind === 'array' && type.size !== undefined && isBareBlockElem(type.elem))
  );
}

function isHeldAsStruct(type: ShaderType): boolean {
  if (type.kind === 'struct') return !type.name.startsWith('_Ph');
  return type.kind === 'vec64' || (type.kind === 'mat' && type.elem === 'f64');
}

export function isModuleOwnedStructUniform(b: ModuleDecl['bindings'][number]): boolean {
  return b.space === 'uniform' && b.owner !== 'host' && isHeldAsStruct(b.type);
}

export function planUniformBlocks(
  m: ModuleDecl,
  taken: Set<string>,
  bindingSpelling: (name: string) => string,
  bad: (candidate: string) => boolean,
): Map<string, UniformBlockSpelling> {
  const out = new Map<string, UniformBlockSpelling>();
  const fresh = (stem: string): string => {
    const name = freshSpelling(stem, (n) => taken.has(n), bad);
    taken.add(name);
    return name;
  };
  const owned = m.bindings
    .filter(
      (b) =>
        b.space === 'uniform' &&
        b.owner !== 'host' &&
        (['scalar', 'vec', 'mat', 'f64'].includes(b.type.kind) ||
          isBareBlockType(b.type) ||
          isModuleOwnedStructUniform(b)),
    )
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const b of owned) {
    const block = fresh(`${b.name}_block`);
    out.set(b.name, {
      block,
      member: isModuleOwnedStructUniform(b) ? bindingSpelling(b.name) : fresh('_value'),
    });
  }
  return out;
}
