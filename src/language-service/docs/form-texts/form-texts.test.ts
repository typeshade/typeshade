// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { declaredForms } from '../../../testing/declared-forms.js';
import { FORM_TEXT_FAMILIES, formTextOf } from './index.js';

const forms = declaredForms();
const unwrapped = (text: string): string => text.replace(/\s+/g, ' ');
const OLD_LEFTOVERS =
  /^The `\w+` argument\.$|^The result(, of type `[^`]+`)?\.$|^(A type|The type of `\w+`)[.:]/;

describe('the form table', () => {
  const everyKey = Object.values(FORM_TEXT_FAMILIES).flatMap((texts) => Object.keys(texts));

  it('holds no form twice across its families', () => {
    expect(new Set(everyKey).size).toBe(everyKey.length);
  });

  it('holds only forms that a declaration of the ambient library has, in the family of the entry', () => {
    const familyOf = new Map(forms.map((f) => [f.key, f.family]));
    const wrong = Object.entries(FORM_TEXT_FAMILIES).flatMap(([family, texts]) =>
      Object.keys(texts).filter((key) => familyOf.get(key) !== family),
    );
    expect(wrong).toEqual([]);
  });

  it('gives each form of a family that it covers one text for each parameter, and one for the result', () => {
    const problems: string[] = [];
    for (const form of forms) {
      if (Object.keys(FORM_TEXT_FAMILIES[form.family] ?? {}).length === 0) continue;
      const entry = formTextOf(form.key);
      if (entry === undefined) {
        problems.push(`${form.key}: no entry`);
        continue;
      }
      const names = form.node.parameters.map((p) => p.name.getText());
      if (form.doc.params.map((p) => p.name).join() !== names.join())
        problems.push(`${form.key}: @param names`);
      if (entry.params.length !== names.length) problems.push(`${form.key}: parameter texts`);
      if ((entry.returns === undefined) !== (form.resultType === 'void'))
        problems.push(`${form.key}: result text`);
      if (form.doc.params.some((p, i) => unwrapped(p.text) !== unwrapped(entry.params[i]!)))
        problems.push(`${form.key}: the @param texts of the declaration are not the entry's`);
    }
    expect(problems).toEqual([]);
  });

  it('leaves no minimal text, and no `number` for a type that the compiler spells f32, i32 or u32', () => {
    const problems: string[] = [];
    for (const form of forms) {
      const entry = formTextOf(form.key);
      if (entry === undefined) continue;
      const texts = [...entry.params, ...(entry.returns === undefined ? [] : [entry.returns])];
      for (const text of texts) {
        if (OLD_LEFTOVERS.test(text)) problems.push(`${form.key}: ${text}`);
        if (/\bnumber\b/.test(text) && !/\bnumber\b/.test(form.node.getText()))
          problems.push(`${form.key}: number in ${text}`);
      }
      for (const typeParam of Object.values(entry.typeParams ?? {}))
        if (OLD_LEFTOVERS.test(typeParam)) problems.push(`${form.key}: ${typeParam}`);
    }
    expect(problems).toEqual([]);
  });
});
