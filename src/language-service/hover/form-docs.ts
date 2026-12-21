import ts from 'typescript';
import type { CallTarget } from './call-line.js';
import { ambientSignatures, type Form } from './forms.js';
import type { HoverTag } from './name-model.js';
import { documentationOf, tagsOf } from './tags-of.js';

export interface FormDocs {
  readonly documentation: string;
  readonly tags: readonly HoverTag[];
}

function declarationOf(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  target: CallTarget,
  form: Form,
): ts.Signature | undefined {
  if (form.signature !== undefined) return form.signature;
  const all = ambientSignatures(checker, sourceFile, target.name);
  const names = form.parameters.map((p) => p.name).join(',');
  return (
    all.find((s) => s.parameters.map((p) => p.name).join(',') === names) ??
    all.find((s) => s.parameters.length === form.parameters.length) ??
    all[0]
  );
}

export function docsOfForm(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  target: CallTarget,
  form: Form,
  resolved?: ts.Signature,
): FormDocs {
  const signature =
    resolved?.declaration === undefined
      ? declarationOf(checker, sourceFile, target, form)
      : resolved;
  if (signature === undefined) return { documentation: '', tags: [] };
  return {
    documentation: documentationOf(signature.getDocumentationComment(checker)),
    tags: tagsOf(signature.getJsDocTags()),
  };
}
