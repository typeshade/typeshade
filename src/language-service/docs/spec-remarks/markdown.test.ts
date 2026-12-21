import { describe, expect, it } from 'bun:test';
import { remarksOfForms, type RemarksForm } from './remarks.js';
import { supportedRemarksForms } from './supported-forms.js';

const FORMS = supportedRemarksForms();

const textOf = (forms: readonly RemarksForm[]): string => {
  const remarks = remarksOfForms(forms);
  if (remarks.kind !== 'text') throw new Error(`no remarks: ${remarks.reason}`);
  return remarks.text;
};

const textOfName = (name: string): string => textOf(FORMS.filter((form) => form.row.name === name));

const outsideCode = (text: string): string => text.replace(/```[\s\S]*?```|`[^`\n]+`/g, '');

describe('the remarks of a declaration read as Markdown', () => {
  it.each(['clamp', 'mix', 'length', 'unpack4xI8'])(
    'holds no angle bracket outside a code span in the remarks of %s',
    (name) => {
      expect(outsideCode(textOfName(name))).not.toMatch(/[<>]/);
    },
  );

  it('puts each parameterization line of clamp in its own paragraph', () => {
    const paragraphs = textOfName('clamp').split('\n\n');
    expect(paragraphs).toContain('`S` is AbstractInt, AbstractFloat, i32, u32, f32, or f16');
    expect(paragraphs).toContain('`T` is S, or `vecN<S>`');
  });

  it('puts each parameterization line of mix in its own paragraph', () => {
    const paragraphs = textOfName('mix').split('\n\n');
    expect(paragraphs).toContain('`S` is AbstractFloat, f32, or f16');
    expect(paragraphs).toContain('`T` is S or `vecN<S>`');
    expect(paragraphs).toContain('`T2` is `vecN<T>`');
  });

  it('wraps a generic of the description in a code span', () => {
    expect(textOfName('unpack4xI8')).toContain('`vec4<i32>`');
  });

  it('pins the text of clamp', () => {
    expect(textOfName('clamp')).toBe(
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

  it('pins the text of mix', () => {
    expect(textOfName('mix')).toBe(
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

  it('holds no generic outside a code span in any supported form', () => {
    for (const name of new Set(FORMS.map((form) => form.row.name))) {
      const remarks = remarksOfForms(FORMS.filter((form) => form.row.name === name));
      if (remarks.kind === 'text')
        expect(outsideCode(remarks.text), name).not.toMatch(/\w<[^>\n]*>/);
    }
  });
});
