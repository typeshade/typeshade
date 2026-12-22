import type { SourceFile, SpreadElement } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { fileRunTable } from '../source-file/run-state.js';
import { markRefused } from './refused-nodes.js';

interface ListSpread {
  readonly diagnostics: TsCompilerDiagnostic[];
  said: TsCompilerDiagnostic;
  named: string | undefined;
  asked: boolean;
}

const LIST_SPREADS = fileRunTable<Map<SpreadElement, ListSpread>>();

export function refuseListSpread(
  spread: SpreadElement,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  diagnostics.push(
    makeDiagnostic(sourceFile, spread, listSpreadMessage(spread, undefined), TS_CODES.HOST_STMT),
  );
  markRefused(sourceFile, spread);
  const spreads = LIST_SPREADS.get(sourceFile) ?? new Map<SpreadElement, ListSpread>();
  spreads.set(spread, { diagnostics, said: diagnostics.at(-1)!, named: undefined, asked: false });
  LIST_SPREADS.set(sourceFile, spreads);
}

function listSpreadMessage(spread: SpreadElement, elements: string | undefined): string {
  const written = `"...${spread.expression.getText()}"`;
  return elements === undefined
    ? `${written} spreads into a list, which a shader array does not do: write the elements ` +
        `one by one.`
    : `${written} spreads a list into a list, which a shader array does not do: write its ` +
        `elements, ${elements}.`;
}

export function nameListSpread(
  spread: SpreadElement,
  elements: string | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const said = LIST_SPREADS.get(sourceFile)?.get(spread);
  if (said === undefined) {
    diagnostics.push(
      makeDiagnostic(sourceFile, spread, listSpreadMessage(spread, elements), TS_CODES.HOST_STMT),
    );
    return;
  }
  const named = !said.asked || said.named === elements ? elements : undefined;
  said.asked = true;
  if (named === said.named) return;
  said.named = named;
  const at = said.diagnostics.indexOf(said.said);
  said.said = makeDiagnostic(
    sourceFile,
    spread,
    listSpreadMessage(spread, named),
    TS_CODES.HOST_STMT,
  );
  if (at >= 0) said.diagnostics[at] = said.said;
}
