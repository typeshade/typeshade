import type { CoreDefRow } from '../../core/builtins/coredef-types.js';
import {
  isAddedByTypeShade,
  remarksOfForms,
  rowsOfDeclaration,
} from '../docs/spec-remarks/index.js';
import type { FunctionSignature } from './declared-function.js';

export type RowsOfName = ReadonlyMap<string, readonly CoreDefRow[]>;

export function remarksOfDeclarations(
  rowsOfName: RowsOfName,
): (signature: FunctionSignature, row?: CoreDefRow) => string | undefined {
  const known = new Map<string, string | undefined>();
  return (signature, row) => {
    if (
      isAddedByTypeShade(
        signature.name,
        signature.parameters.map((p) => p.type),
      )
    )
      return undefined;
    const names = signature.parameters.map((p) => p.name);
    const rows =
      row === undefined
        ? rowsOfDeclaration(rowsOfName.get(signature.name) ?? [], signature)
        : [row];
    if (rows.length === 0) return undefined;
    const key = `${rows.map((r) => r.signature).join(';')}|${names.join(',')}`;
    if (known.has(key)) return known.get(key);
    const remarks = remarksOfForms(rows.map((r) => ({ row: r, names })));
    const text = remarks.kind === 'text' ? remarks.text : undefined;
    known.set(key, text);
    return text;
  };
}
