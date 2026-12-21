import type { SourceFile } from 'typescript/ast';
import type { Signature } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import type { CallTarget } from './call-line.js';
import { ambientSignatures, type Form } from './forms.js';
import type { HoverTag } from './name-model.js';
import { documentationOfDeclaration, tagsOfDeclaration } from './tags-of.js';

export interface FormDocs {
  readonly documentation: string;
  readonly tags: readonly HoverTag[];
}

function declarationOf(
  view: ProgramView,
  sourceFile: SourceFile,
  target: CallTarget,
  form: Form,
): Signature | undefined {
  if (form.signature !== undefined) return form.signature;
  const all = ambientSignatures(view, sourceFile, target.name);
  const names = form.parameters.map((p) => p.name).join(',');
  return (
    all.find(
      (s) =>
        s
          .getParameters()
          .map((p) => p.name)
          .join(',') === names,
    ) ??
    all.find((s) => s.getParameters().length === form.parameters.length) ??
    all[0]
  );
}

export function docsOfForm(
  view: ProgramView,
  sourceFile: SourceFile,
  target: CallTarget,
  form: Form,
  resolved?: Signature,
): FormDocs {
  const signature =
    resolved?.declaration === undefined ? declarationOf(view, sourceFile, target, form) : resolved;
  const declaration = signature?.declaration?.resolve(view.project);
  if (declaration === undefined) return { documentation: '', tags: [] };
  return {
    documentation: documentationOfDeclaration(declaration),
    tags: tagsOfDeclaration(declaration),
  };
}
