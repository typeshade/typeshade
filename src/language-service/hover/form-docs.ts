import type { SignatureDeclaration } from 'typescript/ast';
import type { CallTarget } from './call-line.js';
import { ambientOverloads, type Form } from './forms.js';
import type { HoverTag } from './name-model.js';
import { documentationOfDeclaration, tagsOfDeclaration } from './tags-of.js';

export interface FormDocs {
  readonly documentation: string;
  readonly tags: readonly HoverTag[];
}

function declarationOf(target: CallTarget, form: Form): SignatureDeclaration | undefined {
  if (form.declaration !== undefined) return form.declaration;
  const all = ambientOverloads(target.library, target.name);
  const names = form.parameters.map((p) => p.name).join(',');
  const namesOf = (d: SignatureDeclaration): string =>
    d.parameters.map((p) => p.name.getText()).join(',');
  return (
    all.find((d) => namesOf(d) === names) ??
    all.find((d) => d.parameters.length === form.parameters.length) ??
    all[0]
  );
}

export function docsOfForm(
  target: CallTarget,
  form: Form,
  resolved?: SignatureDeclaration,
): FormDocs {
  const declaration = resolved ?? declarationOf(target, form);
  if (declaration === undefined) return { documentation: '', tags: [] };
  return {
    documentation: documentationOfDeclaration(declaration),
    tags: tagsOfDeclaration(declaration),
  };
}
