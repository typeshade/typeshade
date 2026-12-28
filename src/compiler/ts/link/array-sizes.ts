import type { EntityName, Identifier, TypeNode } from 'typescript/ast';
import {
  isConditionalTypeNode,
  isQualifiedName,
  isShorthandPropertyAssignment,
  isTypeQueryNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Symbol } from 'typescript/sync';
import { isLengthPosition } from '../array-limits/length-name.js';
import type { LinkSymbols } from './link-symbols.js';
import type { Unit } from './types.js';
import type { Units } from './units.js';

export interface ArraySizes {
  sizeValueOf(id: Identifier): { unit: Unit; name: string } | 'refused' | 'local' | undefined;
}

function wholeName(id: Identifier): EntityName {
  let name: EntityName = id;
  while (isQualifiedName(name.parent)) name = name.parent;
  return name;
}

export function sizeThatNames(id: Identifier): TypeNode | undefined {
  const named = wholeName(id).parent;
  if (isTypeReferenceNode(named)) return isLengthPosition(named) ? named : undefined;
  const projected = named.parent;
  return isTypeQueryNode(named) && isConditionalTypeNode(projected) && isLengthPosition(projected)
    ? projected
    : undefined;
}

export const isArraySize = (id: Identifier): boolean =>
  isTypeReferenceNode(id.parent) && isLengthPosition(id.parent);

function valueInSize(symbols: LinkSymbols, id: Identifier): Symbol | undefined {
  const name = id.parent;
  if (!isQualifiedName(name) || name.left === id) return symbols.valueAt(id);
  const { left } = name as { readonly left: EntityName };
  const written = valueInSize(symbols, isQualifiedName(left) ? (left.right as Identifier) : left);
  const owner = written && symbols.resolveAlias(written);
  return owner && symbols.memberNamed(owner, id.text);
}

export function symbolRead(symbols: LinkSymbols, id: Identifier): Symbol | undefined {
  if (isShorthandPropertyAssignment(id.parent)) return symbols.shorthandValueOf(id.parent);
  return (
    (sizeThatNames(id) === undefined ? undefined : valueInSize(symbols, id)) ?? symbols.symbolAt(id)
  );
}

export function readsConstantLength(symbols: LinkSymbols, id: Identifier): boolean {
  if (sizeThatNames(id) === undefined) return false;
  const name = wholeName(id);
  const read = valueInSize(symbols, isQualifiedName(name) ? (name.right as Identifier) : name);
  const constant = read && symbols.resolveAlias(read);
  return constant !== undefined && (constant.flags & SymbolFlags.Variable) !== 0;
}

export function createArraySizes(
  symbols: LinkSymbols,
  units: Units,
  importsTypeOnly: (symbol: Symbol) => boolean,
): ArraySizes {
  const typeNamed = (id: Identifier) => {
    const written = symbols.symbolAt(id);
    const symbol = written && symbols.resolveAlias(written);
    if (symbol === undefined || (symbol.flags & SymbolFlags.Type) === 0) return undefined;
    if (symbols.declarationsOf(symbol).length === 0) return undefined;
    return units.topNameOf(symbol, 'type') ?? 'local';
  };
  return {
    sizeValueOf(id) {
      const local = symbols.valueAt(id);
      if (local === undefined || importsTypeOnly(local)) return typeNamed(id);
      const symbol = symbols.resolveAlias(local);
      return symbol === undefined ? 'refused' : (units.topNameOf(symbol) ?? 'local');
    },
  };
}
