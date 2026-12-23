import type { FormText } from '../types.js';
import { ENGLISH } from '../../text/en/index.js';

const t = ENGLISH.forms.constructors.matrix;

const ARITIES = [2, 3, 4] as const;

export interface MatrixForm {
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  readonly types: readonly string[];
}

const scalarNames = (columns: number, rows: number): string[] =>
  Array.from(
    { length: columns * rows },
    (_, k) => `c${String(Math.floor(k / rows))}r${String(k % rows)}`,
  );

export function matrixFormText(form: MatrixForm): FormText {
  const { columns, rows, types } = form;
  const result = `mat${String(columns)}x${String(rows)}`;
  if (types.length === 0) return { params: [], returns: t.zero(result) };
  if (types.length === columns && types[0] === `vec${String(rows)}`) {
    const names = types.map((_, i) => `column${String(i)}`);
    return {
      params: types.map((type, i) => t.column(i, type)),
      returns: t.fromColumns(result, names),
    };
  }
  if (types[0] === 'number') {
    const names = scalarNames(columns, rows);
    return {
      params: names.map((name) => t.component(name.charAt(1), name.charAt(3))),
      returns: t.fromComponents(result, names[0]!, names.at(-1)!),
    };
  }
  const source = types[0]!;
  if (source === result) return { params: [t.copyParam(source)], returns: t.copyResult };
  return {
    params: [t.truncateParam(source, columns, rows)],
    returns: t.truncateResult(result),
  };
}

export function matrixForms(): MatrixForm[] {
  return ARITIES.flatMap((columns) =>
    ARITIES.flatMap((rows) => {
      const base = `mat${String(columns)}x${String(rows)}`;
      const names =
        columns === rows ? [base, `${base}f`, `mat${String(columns)}`] : [base, `${base}f`];
      const sources = ARITIES.flatMap((c2) =>
        ARITIES.flatMap((r2) =>
          c2 >= columns && r2 >= rows ? [`mat${String(c2)}x${String(r2)}`] : [],
        ),
      );
      return names.flatMap((name) =>
        [
          [],
          Array<string>(columns).fill(`vec${String(rows)}`),
          Array<string>(columns * rows).fill('number'),
          ...sources.map((source) => [source]),
        ].map((types) => ({ name, columns, rows, types })),
      );
    }),
  );
}
