import { remarksOfForms, supportedRemarksForms } from '../docs/spec-remarks/index.js';

const SCALAR_PARAMETER = /^(?:f32|f16|i32|u32|bool)$/;

export function mathRemarks(
  wgslName: string | undefined,
  names: readonly string[],
): string | undefined {
  if (wgslName === undefined) return undefined;
  const forms = supportedRemarksForms().filter(
    ({ row }) =>
      row.name === wgslName &&
      row.params.length === names.length &&
      row.params.every((p) => SCALAR_PARAMETER.test(p.type) || /^T\d?$/.test(p.type)),
  );
  if (forms.length === 0) return undefined;
  const remarks = remarksOfForms(forms.map(({ row }) => ({ row, names })));
  return remarks.kind === 'text' ? remarks.text : undefined;
}
