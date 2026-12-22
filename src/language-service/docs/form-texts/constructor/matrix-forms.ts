import type { FormText } from '../types.js';
import { genericVectorTypeName, listed, shownType } from './element-kinds.js';

const ARITIES = [2, 3, 4] as const;

export interface MatrixForm {
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  readonly generic: boolean;
  readonly types: readonly string[];
}

const scalarNames = (columns: number, rows: number): string[] =>
  Array.from(
    { length: columns * rows },
    (_, k) => `c${String(Math.floor(k / rows))}r${String(k % rows)}`,
  );

const ELEMENT_TYPE_PARAMETER = {
  T: 'The element type of the matrix: `f32` or `f64`. Defaults to `f32`.',
};

export function matrixFormText(form: MatrixForm): FormText {
  const text = textOfMatrix(form);
  return form.generic ? { ...text, typeParams: ELEMENT_TYPE_PARAMETER } : text;
}

function textOfMatrix(form: MatrixForm): FormText {
  const { columns, rows, types } = form;
  const result = `\`mat${String(columns)}x${String(rows)}\``;
  if (types.length === 0) return { params: [], returns: `A ${result} with every component 0.` };
  if (
    types.length === columns &&
    (types[0] === `vec${String(rows)}` || types[0] === genericVectorTypeName(rows))
  ) {
    const names = types.map((_, i) => `column${String(i)}`);
    return {
      params: types.map(
        (type, i) =>
          `Column ${String(i)} of the result, a \`${shownType(type)}\` with one component for each row.`,
      ),
      returns: `A ${result} whose columns are ${listed(names)}, in this order.`,
    };
  }
  if (types[0] === 'number') {
    const names = scalarNames(columns, rows);
    return {
      params: names.map(
        (name) =>
          `The component of the result in column ${name.charAt(1)} and row ${name.charAt(3)}, ${form.generic ? 'of the element type `T`' : 'an `f32`'}.`,
      ),
      returns: `A ${result} filled column by column from \`${names[0]!}\` to \`${names.at(-1)!}\`.`,
    };
  }
  const source = types[0]!.split(' | ')[0]!;
  if (source === `mat${String(columns)}x${String(rows)}`)
    return { params: [`The \`${source}\` to copy.`], returns: 'A copy of `value`.' };
  return {
    params: [
      `The \`${source}\` to truncate. The result keeps its first ${String(columns)} columns and the first ${String(rows)} components of each.`,
    ],
    returns: `The upper-left part of \`value\`, as a ${result}.`,
  };
}

export function matrixForms(): MatrixForm[] {
  return ARITIES.flatMap((columns) =>
    ARITIES.flatMap((rows) => {
      const base = `mat${String(columns)}x${String(rows)}`;
      const square = columns === rows;
      const names = square ? [base, `${base}f`, `mat${String(columns)}`] : [base, `${base}f`];
      const sources = ARITIES.flatMap((c2) =>
        ARITIES.flatMap((r2) => {
          if (c2 < columns || r2 < rows) return [];
          const source = `mat${String(c2)}x${String(r2)}`;
          return [square && c2 === r2 ? `${source} | ${source}<f64>` : source];
        }),
      );
      return names.flatMap((name) => {
        const generic = square && name !== `${base}f`;
        const column = generic ? genericVectorTypeName(rows) : `vec${String(rows)}`;
        return [
          [],
          Array<string>(columns).fill(column),
          Array<string>(columns * rows).fill('number'),
          ...sources.map((source) => [source]),
        ].map((types) => ({ name, columns, rows, generic, types }));
      });
    }),
  );
}
