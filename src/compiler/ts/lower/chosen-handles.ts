// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import { stageOf, type FuncDecl } from '../../../core/ir/nodes.js';
import { scopedNamesOf } from '../../../core/ir/scoped-names.js';
import { chosenHandlesFrom, type ChosenHandle } from '../../../core/passes/chosen-handles.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';

function sentenceOf({ in: f, name, type }: ChosenHandle): string {
  const what = type.kind.startsWith('sampler') ? 'sampler' : 'texture';
  const shown = scopedNamesOf(f)?.find((n) => n.ir === name)?.source ?? name;
  const chooser =
    name === undefined
      ? `"${f.name}" returns one ${what} or another`
      : `"${shown}" names one ${what} and then another`;
  return (
    `${chooser}: a ${what} is a resource handle, which is not a value, and no variable can hold ` +
    `one. Read each ${what} where it is used, and select between the results.`
  );
}

export function refuseChosenHandles(
  sourceFile: SourceFile,
  funcs: readonly FuncDecl[],
  diagnostics: TsCompilerDiagnostic[],
): void {
  const entries = funcs.filter((f) => stageOf(f) !== undefined);
  for (const chosen of chosenHandlesFrom({ funcs }, entries))
    diagnostics.push(
      diagnosticAtSpan(
        sourceFile,
        chosen.span,
        undefined,
        sentenceOf(chosen),
        TS_CODES.UNSUPPORTED,
      ),
    );
}
