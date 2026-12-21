import type { CoreDefRow } from '../core/builtins/coredef-types.js';
import { SHADE_DTS } from '../language-service/ambient.js';
import {
  flatSignature,
  type DeclaredTypeParameter,
  parseFunctionSignature,
} from '../language-service/ambient/declared-function.js';
import { generatedForms } from '../language-service/builtin-signatures.js';
import { formKeyOf } from '../language-service/docs/form-texts/form-key.js';
import {
  declarationFamily,
  docOfDeclaration,
  functionDeclarations,
} from './ambient-function-docs.js';
import type { DeclaredDoc, DeclaredNode } from './ambient-function-docs.js';
import { mathForms } from './math-forms.js';

export interface DeclaredForm {
  readonly key: string;
  readonly family: string;
  readonly name: string;
  readonly node: DeclaredNode;
  readonly doc: DeclaredDoc;
  readonly parameterTypes: readonly string[];
  readonly resultType: string;
  readonly typeParameters: readonly DeclaredTypeParameter[];
  readonly row: CoreDefRow | undefined;
}

const flat = (text: string): string => flatSignature(parseFunctionSignature(text));

function signatureOfGenerated(): ReadonlyMap<string, CoreDefRow> {
  const found = new Map<string, CoreDefRow>();
  for (const forms of generatedForms().values())
    for (const form of forms) found.set(flat(form.declaration), form.row);
  return found;
}

export function declaredForms(text: string = SHADE_DTS): DeclaredForm[] {
  const rows = new Map(signatureOfGenerated());
  const functions = functionDeclarations(text).map((node) => {
    const parsed = parseFunctionSignature(node.getText());
    const types = parsed.parameters.map((p) => p.type);
    const row = rows.get(flatSignature(parsed));
    rows.delete(flatSignature(parsed));
    const name = node.name!.text;
    return {
      key: formKeyOf(name, types, row),
      family: declarationFamily(name),
      name,
      node,
      doc: docOfDeclaration(node),
      parameterTypes: types,
      resultType: parsed.result,
      typeParameters: parsed.typeParameters,
      row,
    };
  });
  return [...functions, ...mathForms()];
}
