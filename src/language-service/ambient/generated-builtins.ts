import { isRemovedCall } from '../../compiler/ts/removed-names.js';
import { FUNCTION_DOCS } from '../docs.js';
import { generatedForms } from '../builtin-signatures.js';
import type { CoreDefRow } from '../../core/builtins/coredef-types.js';
import { functionDocParts } from './function-doc-parts.js';
import { layoutSignature } from './function-layout.js';
import { remarksOfDeclarations } from './function-remarks.js';
import { parseFunctionSignature, statementEnd } from './declared-function.js';
import { renderTsDoc } from './tsdoc.js';

const GENERATED_FORMS = new Map([...generatedForms()].filter(([name]) => !isRemovedCall(name)));

const remarksOfDeclaration = remarksOfDeclarations(
  new Map([...GENERATED_FORMS].map(([name, forms]) => [name, forms.map((f) => f.row)])),
);

export const GENERATED = new Map(
  [...GENERATED_FORMS].map(([name, forms]) => [name, forms.map((f) => f.declaration)]),
);

function documented(statement: string, row?: CoreDefRow): string[] {
  const signature = parseFunctionSignature(statement);
  const doc = renderTsDoc(functionDocParts(signature, remarksOfDeclaration(signature, row), row));
  return [...doc.split('\n'), ...layoutSignature(signature, statement).split('\n')];
}

function dropDocAbove(out: string[]): void {
  if (!out.at(-1)?.trimEnd().endsWith('*/')) return;
  let at = out.length - 1;
  while (at > 0 && !out[at]!.trimStart().startsWith('/**')) at--;
  out.length = at;
}

export function withGeneratedBuiltins(dts: string): string {
  const pending = new Map(GENERATED_FORMS);
  const lines = dts.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const name = /^declare function (\w+)[<(]/.exec(line)?.[1];
    if (name === undefined || !Object.hasOwn(FUNCTION_DOCS, name)) {
      out.push(line);
      continue;
    }
    const end = statementEnd(lines, i);
    dropDocAbove(out);
    for (const form of pending.get(name) ?? []) out.push(...documented(form.declaration, form.row));
    pending.delete(name);
    out.push(...documented(lines.slice(i, end + 1).join('\n')));
    i = end;
  }
  for (const forms of pending.values())
    for (const form of forms) out.push(...documented(form.declaration, form.row));
  return out.join('\n');
}
