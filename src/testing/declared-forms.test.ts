import { describe, expect, it } from 'bun:test';
import { SHADE_DTS } from '../language-service/ambient.js';
import {
  flatSignature,
  parseFunctionSignature,
} from '../language-service/ambient/declared-function.js';
import { generatedForms } from '../language-service/builtin-signatures.js';
import { declaredForms } from './declared-forms.js';
import { functionDeclarations } from './ambient-function-docs.js';

const flat = (text: string): string => flatSignature(parseFunctionSignature(text));

describe('the declared forms of the ambient library', () => {
  it('puts each generated declaration before the first declaration of its name that no row generates', () => {
    const declarations = new Map<string, string[]>();
    for (const node of functionDeclarations(SHADE_DTS)) {
      const name = node.name!.text;
      declarations.set(name, [...(declarations.get(name) ?? []), flat(node.getText())]);
    }
    const misplaced: string[] = [];
    for (const [name, generated] of generatedForms()) {
      const generatedFlats = new Set(generated.map((form) => flat(form.declaration)));
      const flats = declarations.get(name) ?? [];
      const firstForeign = flats.findIndex((f) => !generatedFlats.has(f));
      const lastGenerated = flats.map((f) => generatedFlats.has(f)).lastIndexOf(true);
      if (firstForeign !== -1 && lastGenerated > firstForeign) misplaced.push(name);
    }
    expect(misplaced).toEqual([]);
  });

  it('holds one key for each form, except the pinned repeats', () => {
    const keys = declaredForms().map((form) => form.key);
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual(['bool(number | bool)']);
  });
});
