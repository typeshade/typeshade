import type { Identifier, Node } from 'typescript/ast';
import {
  isIdentifier,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import type { LinkSymbols } from './link-symbols.js';
import { topStatementOf } from './statements.js';
import type { ProgramFile, Unit } from './types.js';
import type { Units } from './units.js';

export interface ArraySizes {
  isArraySize(id: Identifier): boolean;
  sizeValueOf(
    file: ProgramFile,
    id: Identifier,
  ): { unit: Unit; name: string } | 'refused' | undefined;
}

export function createArraySizes(
  symbols: LinkSymbols,
  units: Units,
  importsTypeOnly: (symbol: Symbol) => boolean,
): ArraySizes {
  return {
    isArraySize(id) {
      const size = id.parent;
      const arrayType = size.parent;
      return (
        isTypeReferenceNode(arrayType) &&
        isIdentifier(arrayType.typeName) &&
        arrayType.typeName.text === 'array' &&
        arrayType.typeArguments?.[1] === size
      );
    },
    sizeValueOf(file, id) {
      const local = symbols.valuesInScope(file).get(id.text);
      if (local === undefined || importsTypeOnly(local)) return undefined;
      const symbol = symbols.resolveAlias(local);
      if (symbol === undefined) return 'refused';
      for (const d of symbols.declarationsOf(symbol)) {
        if (isInterfaceDeclaration(d) || isTypeAliasDeclaration(d)) continue;
        const stmt = topStatementOf(d);
        const unit = stmt === undefined ? undefined : units.unitOfStatement.get(stmt);
        const name = (d as { name?: Node }).name;
        if (unit !== undefined && name !== undefined && isIdentifier(name)) {
          return { unit, name: name.text };
        }
      }
      return undefined;
    },
  };
}
