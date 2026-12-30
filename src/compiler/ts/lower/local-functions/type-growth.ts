import type { Node } from 'typescript/ast';
import { isCallExpression, isClassLikeDeclaration, isIdentifier } from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { currentTypeArguments } from '../../generics.js';
import { optionalInner } from '../../optional.js';
import { isCodeSignature } from '../../syntax/code-signature.js';
import { unionMembers } from '../../union/registry.js';

const MOST_TIMES_GROWN = 5;

const levelsOf = (type: ShaderType): number => {
  const inner = optionalInner(type);
  if (inner !== undefined) return levelsOf(inner);
  const members = unionMembers(type);
  if (members !== undefined) return 1 + Math.max(...members.map(levelsOf));
  return type.kind === 'array' ? 1 + levelsOf(type.elem) : 0;
};

export const typeLevelsNow = (): number =>
  Math.max(0, ...[...(currentTypeArguments()?.values() ?? [])].map(levelsOf));

export function typeParametersAround(node: Node): Set<string> {
  const names = new Set<string>();
  for (let at: Node | undefined = node; at !== undefined; at = at.parent)
    if (isCodeSignature(at) || isClassLikeDeclaration(at))
      for (const p of at.typeParameters ?? []) names.add(p.name.text);
  return names;
}

function writesFixedTypes(node: Node): boolean {
  if (!isCallExpression(node) || node.typeArguments === undefined) return false;
  const open = typeParametersAround(node);
  const isFixed = (type: Node): boolean =>
    !(isIdentifier(type) && open.has(type.text)) &&
    type.forEachChild((child) => !isFixed(child)) !== true;
  return node.typeArguments.every(isFixed);
}

export class TypeGrowth {
  private readonly endless = new Set<string>();

  hasNoEnd(name: string, levels: readonly number[], node: Node): boolean {
    const highest = Math.max(...levels);
    if (levels.length === 0 || typeLevelsNow() <= highest || writesFixedTypes(node)) return false;
    const grown = levels.filter((level, i) => level > Math.max(...levels.slice(0, i))).length;
    if (grown > MOST_TIMES_GROWN) this.endless.add(name);
    return this.endless.has(name);
  }
}
