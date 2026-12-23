// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { declaredForms } from '../../../testing/declared-forms.js';
import { FORM_TEXT_FAMILIES, formTextOf } from './index.js';
import { PARAMETER_NAMES, declarationForm } from '../parameter-names/index.js';
import { identifierOf, NO_SPEC_NAMES } from './no-spec-names.js';
import { specNamesOf, specParameterNames, withSpecName } from './spec-names.js';

const forms = declaredForms();
const shapeOf = (form: (typeof forms)[number]) => ({
  name: form.name,
  typeParameters: form.typeParameters,
  parameterTypes: form.parameterTypes,
});
const namesOf = (form: (typeof forms)[number]) => specParameterNames(shapeOf(form), form.row);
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
      if (
        form.doc.params.some(
          (p, i) =>
            unwrapped(p.text) !==
            unwrapped(withSpecName(entry.params[i]!, p.name, namesOf(form)?.[i])),
        )
      )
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

describe('the name of the specification in a parameter text', () => {
  const covered = forms.filter((f) => formTextOf(f.key) !== undefined);
  const withoutNames = forms.flatMap((form) => {
    const found = specNamesOf(shapeOf(form), form.row);
    return found.kind === 'none' ? [{ form, reason: found.reason }] : [];
  });

  it('is stated for each parameter of a covered form whose name differs from the specification', () => {
    const withNames = covered.filter((f) => namesOf(f) !== undefined);
    expect(withNames.length).toBeGreaterThan(0);
    const wrong: string[] = [];
    for (const form of withNames) {
      const names = namesOf(form)!;
      form.doc.params.forEach((param, i) => {
        const states = param.text.replace(/\s+/g, ' ').endsWith(`WGSL names it \`${names[i]}\`.`);
        if (states !== (names[i] !== param.name)) wrong.push(`${form.key}: ${param.name}`);
      });
    }
    expect(wrong).toEqual([]);
  });

  it('gives as many names as the declaration has parameters', () => {
    const wrong = forms.filter(
      (f) => (namesOf(f)?.length ?? f.parameterTypes.length) !== f.parameterTypes.length,
    );
    expect(wrong.map((f) => f.key)).toEqual([]);
  });

  it('gives every declared form its names, except the pinned forms that have no overload of the specification', () => {
    const found = withoutNames
      .map(({ form, reason }) => `${reason}\t${identifierOf(form.key)}`)
      .sort();
    const pinned = NO_SPEC_NAMES.flatMap((group) =>
      group.forms.map((key) => `${group.reason}\t${key}`),
    ).sort();
    expect(found).toEqual(pinned);
  });

  it('gives each pinned group a reason of its own and holds no pinned form twice', () => {
    const keys = NO_SPEC_NAMES.flatMap((group) => group.forms);
    expect(keys.length - new Set(keys).size).toBe(
      keys.filter((k) => k.startsWith('select(')).length - 1,
    );
    expect(new Set(NO_SPEC_NAMES.map((g) => `${g.reason}|${g.why}`)).size).toBe(
      NO_SPEC_NAMES.length,
    );
    expect(NO_SPEC_NAMES.map((g) => g.why)).not.toContain('UNCLASSIFIED');
  });

  it('names a parameter of the atomic forms that the specification names otherwise', () => {
    const add = covered.find((f) => f.name === 'atomicAdd')!;
    expect(add.doc.params.map((p) => p.text.replace(/\s+/g, ' ').split('. ').at(-1))).toEqual([
      'WGSL names it `atomic_ptr`.',
      'WGSL names it `v`.',
    ]);
  });

  it('names the parameters of a constructor and of a texture form without a row of the table', () => {
    const named = (name: string, types: string) =>
      namesOf(forms.find((f) => f.name === name && f.parameterTypes.join(', ') === types)!);
    expect(named('vec3', 'vec2, number')).toEqual(['v1', 'e1']);
    expect(named('vec3', 'number, vec2')).toEqual(['e1', 'v1']);
    expect(named('vec3i', 'number, number, number')).toEqual(['e1', 'e2', 'e3']);
    expect(named('textureSample', 'texture_2d<f32>, sampler, vec2')).toEqual(['t', 's', 'coords']);
  });
});

describe('the parameter-name table and the form table', () => {
  it('has a form text for each form of a covered family that the parameter-name table names (inclusion, not equality)', () => {
    const named = new Set(Object.keys(PARAMETER_NAMES));
    const missing = forms
      .filter((f) => Object.keys(FORM_TEXT_FAMILIES[f.family] ?? {}).length > 0)
      .filter((f) => named.has(declarationForm(f.name, f.parameterTypes)))
      .filter((f) => formTextOf(f.key) === undefined);
    expect(missing.map((f) => f.key)).toEqual([]);
  });
});

const byName = (_key: string, value: unknown): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;

describe('the form texts', () => {
  it('keeps every text identical, in any order of the form keys', () => {
    const sha256 = createHash('sha256')
      .update(JSON.stringify(FORM_TEXT_FAMILIES, byName))
      .digest('hex');
    expect(sha256).toBe('fe4cfd44a8b9bb0b13fde524ab531931227b4e6461f4b926687e971630b61b7a');
  });
});
