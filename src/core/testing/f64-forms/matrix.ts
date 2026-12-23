import { f64T, i32T, type Expr, type ShaderType } from '../../ir/index.js';
import {
  absolute,
  between,
  calls,
  EXACT,
  mat64,
  operates,
  returns,
  sampled,
  vec64,
  wholeBelow,
  type F64Form,
  type Lanes,
  type Sampler,
} from './form.js';
import { cancellingMatrices } from './cancelling.js';
import { shapedForm, WIDTHS, written } from './vector.js';

const construct = (type: ShaderType, args: readonly Expr[]): Expr => ({
  op: 'construct',
  type,
  args: [...args],
});

const word: Sampler = (random) => Math.fround(between(-4, 4)(random));

function columns(cols: Lanes, rows: Lanes, name: string): readonly F64Form[] {
  const m = mat64(cols, rows);
  const column = vec64(rows);
  const columnAt = (base: Expr, idx: Expr): Expr => ({ op: 'index', type: column, base, idx });
  const inputs: F64Form['sample'] = (random) => [
    sampled(m, between(-4, 4), random),
    wholeBelow(cols)(random),
    sampled(column, between(-4, 4), random),
  ];
  return [
    {
      name: `${name}_column_at`,
      params: [m, i32T],
      ret: column,
      body: returns(([a, i]) => columnAt(a!, i!)),
      sample: (random) => inputs(random).slice(0, 2),
      within: EXACT,
    },
    {
      name: `${name}_write_column_at`,
      params: [m, i32T, column],
      ret: m,
      body: written(m, (place, [, i, x]) => [
        { s: 'assign', target: columnAt(place, i!), expr: x! },
      ]),
      sample: inputs,
      within: EXACT,
    },
    {
      name: `${name}_write_element_at`,
      params: [m, i32T, f64T],
      ret: m,
      body: written(m, (place, [, i, x]) => [
        {
          s: 'assign',
          target: { op: 'member', type: f64T, base: columnAt(place, i!), field: 'y' },
          expr: x!,
        },
      ]),
      sample: (random) => [...inputs(random).slice(0, 2), sampled(f64T, between(-4, 4), random)],
      within: EXACT,
    },
  ];
}

function built(cols: Lanes, rows: Lanes, name: string): readonly F64Form[] {
  const m = mat64(cols, rows);
  const plain: ShaderType = { kind: 'mat', cols, rows, elem: 'f32' };
  const repeated = (type: ShaderType, count: number): ShaderType[] =>
    Array.from({ length: count }, () => type);
  const whole = returns((args) => construct(m, args));
  return [
    shapedForm(`${name}_of_columns`, repeated(vec64(rows), cols), m, whole, EXACT),
    shapedForm(`${name}_of_scalars`, repeated(f64T, cols * rows), m, whole, EXACT),
    shapedForm(
      `${name}_narrow`,
      [m],
      plain,
      returns((args) => construct(plain, args)),
      EXACT,
    ),
    {
      name: `${name}_widen`,
      params: [plain],
      ret: m,
      body: whole,
      sample: (random) => [Array.from({ length: cols * rows }, () => word(random))],
      within: EXACT,
    },
  ];
}

function products(cols: Lanes, rows: Lanes, name: string): readonly F64Form[] {
  const m = mat64(cols, rows);
  const turned = mat64(rows, cols);
  const forms = [
    shapedForm(`${name}_add`, [m, m], m, operates('+', m)),
    shapedForm(`${name}_sub`, [m, m], m, operates('-', m)),
    shapedForm(`${name}_mul_scalar`, [m, f64T], m, operates('*', m)),
    shapedForm(`scalar_mul_${name}`, [f64T, m], m, operates('*', m)),
    shapedForm(`${name}_mul_vector`, [m, vec64(cols)], vec64(rows), operates('*', vec64(rows))),
    shapedForm(`vector_mul_${name}`, [vec64(rows), m], vec64(cols), operates('*', vec64(cols))),
    shapedForm(`${name}_transpose`, [m], turned, calls('transpose', turned), EXACT),
    ...WIDTHS.map((n) =>
      shapedForm(
        `${name}_mul_m${n}x${cols}`,
        [m, mat64(n, cols)],
        mat64(n, rows),
        operates('*', mat64(n, rows)),
      ),
    ),
  ];
  return cols === rows
    ? [...forms, shapedForm(`${name}_determinant`, [m], f64T, calls('determinant'), absolute(36))]
    : forms;
}

export const MATRIX_FORMS: readonly F64Form[] = WIDTHS.flatMap((cols) => [
  ...cancellingMatrices(cols),
  ...WIDTHS.flatMap((rows) => {
    const name = `m${cols}x${rows}`;
    return [
      ...products(cols, rows, name),
      ...built(cols, rows, name),
      ...columns(cols, rows, name),
    ];
  }),
]);
