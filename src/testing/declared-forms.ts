import { SHADE_DTS } from '../language-service/ambient.js';
import {
  flatSignature,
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
}

const flat = (text: string): string => flatSignature(parseFunctionSignature(text));

function signatureOfGenerated(): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const forms of generatedForms().values())
    for (const form of forms) found.set(flat(form.declaration), form.row.signature);
  return found;
}

export function declaredForms(text: string = SHADE_DTS): DeclaredForm[] {
  const rows = signatureOfGenerated();
  const functions = functionDeclarations(text).map((node) => {
    const parsed = parseFunctionSignature(node.getText());
    const types = parsed.parameters.map((p) => p.type);
    const row = rows.get(flatSignature(parsed));
    const name = node.name!.text;
    return {
      key: formKeyOf(name, types, row === undefined ? undefined : { signature: row }),
      family: declarationFamily(name),
      name,
      node,
      doc: docOfDeclaration(node),
      parameterTypes: types,
      resultType: parsed.result,
    };
  });
  return [...functions, ...mathForms()];
}
