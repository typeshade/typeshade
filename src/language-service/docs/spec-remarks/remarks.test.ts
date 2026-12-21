import { describe, expect, it } from 'bun:test';
import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { remarksOfForms, type RemarksForm } from './remarks.js';
import { supportedRemarksForms } from './supported-forms.js';

const FORMS = supportedRemarksForms();

const formsOf = (name: string): RemarksForm[] => FORMS.filter((f) => f.row.name === name);

const formOf = (signature: string, names?: readonly string[]): RemarksForm => {
  const form = FORMS.find((f) => f.row.signature === signature)!;
  return { row: form.row as CoreDefRow, names: names ?? form.names };
};

const textOf = (forms: readonly RemarksForm[]): string => {
  const remarks = remarksOfForms(forms);
  if (remarks.kind !== 'text') throw new Error(`no remarks: ${remarks.reason}`);
  return remarks.text;
};

describe('the remarks of a declaration', () => {
  it('renames clamp and keeps low and high', () => {
    const text = textOf(formsOf('clamp'));
    expect(text).toBe(
      [
        'WGSL specification, § `clamp`, adapted (parameter names):',
        '`fn clamp(x: T, low: T, high: T) -> T`',
        '`S` is AbstractInt, AbstractFloat, i32, u32, f32, or f16',
        '`T` is S, or `vecN<S>`',
        'Restricts the value of `x` within a range.',
        'If `T` is an integer type, then the result is `min(max(x, low), high)`.',
        'If `T` is a floating-point type, then the result is either `min(max(x, low), high)`, or the median of the three values `x`, `low`, `high`.',
        'Component-wise when `T` is a vector.',
        'If `low` is greater than `high`, then:\n* It is a shader-creation error if `low` and `high` are const-expressions.\n* It is a pipeline-creation error if `low` and `high` are override-expressions.',
      ].join('\n\n'),
    );
  });

  it('quotes each overload of mix after its signature line, in the order of the specification', () => {
    expect(textOf(formsOf('mix'))).toBe(
      [
        'WGSL specification, § `mix`, adapted (parameter names):',
        '`fn mix(a: T, b: T, t: T) -> T`',
        '`S` is AbstractFloat, f32, or f16',
        '`T` is S or `vecN<S>`',
        'Returns the linear blend of `a` and `b` (e.g. `a * (T(1) - t) + b * t`). Component-wise when `T` is a vector.',
        '`fn mix(a: T2, b: T2, t: T) -> T2`',
        '`T` is AbstractFloat, f32, or f16',
        '`T2` is `vecN<T>`',
        'Returns the component-wise linear blend of `a` and `b`, using scalar blending factor `t` for each component.\nSame as `mix(a, b, T2(t))`.',
      ].join('\n\n'),
    );
  });

  it('quotes one overload once when two forms match it', () => {
    const remarks = remarksOfForms(formsOf('clamp'));
    expect(remarks.kind === 'text' && remarks.overloads).toEqual([0]);
  });

  it('refuses a rename whose target occurs in the text, and keeps the names of the specification', () => {
    const forms = [
      formOf('fn smoothstep<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, vec<N, T>) -> vec<N, T>', [
        'a',
        'b',
        't',
      ]),
    ];
    const remarks = remarksOfForms(forms);
    expect(remarks).toMatchObject({
      kind: 'text',
      adapted: false,
      refused: ['t'],
    });
    const text = textOf(forms);
    expect(
      text.startsWith(
        'WGSL specification, § `smoothstep`:\n\n`fn smoothstep(edge0: T, edge1: T, x: T) -> T`',
      ),
    ).toBe(true);
    expect(text).toContain('`t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)`');
  });

  it('drops "adapted" when the declared names are the names of the specification', () => {
    const text = textOf(formsOf('smoothstep'));
    expect(text.split('\n')[0]).toBe('WGSL specification, § `smoothstep`:');
  });

  it('gives no remarks, and the reason, for a form with more than one overload', () => {
    expect(remarksOfForms(formsOf('extractBits'))).toEqual({
      kind: 'none',
      reason: 'more than one overload',
    });
  });

  it('gives no remarks for a name the specification does not have', () => {
    const form = formsOf('abs')[0]!;
    const row = { ...form.row, name: 'notABuiltin' };
    expect(remarksOfForms([{ row, names: form.names }])).toEqual({
      kind: 'none',
      reason: 'no overload',
    });
  });

  it('never holds a comment terminator', () => {
    for (const name of new Set(FORMS.map((f) => f.row.name))) {
      const remarks = remarksOfForms(formsOf(name));
      if (remarks.kind === 'text') expect(remarks.text).not.toContain('*/');
    }
  });
});
