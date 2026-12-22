import type { ImportHooks } from '../../compiler/ts/link.js';
import { unlessNotInitialized } from '../../compiler/ts/program/not-initialized.js';
import { planInsertions, Projection } from '../projection.js';
import { analyseWritten, ownSentences } from './written-analysis.js';

type Sentences = ReturnType<typeof ownSentences>;

export interface ProjectedText {
  readonly projection: Projection;
  readonly isAnalysisLost: boolean;
}

function sentencesOnOwnTree(
  text: string,
  fileName: string,
  imports: ImportHooks,
): Sentences | undefined {
  const analysis = unlessNotInitialized(
    () => analyseWritten(`${text}\n`, fileName, imports),
    () => undefined,
  );
  return analysis && ownSentences(analysis);
}

export function projectText(
  text: string,
  fileName: string,
  imports: ImportHooks,
  readsRewrittenText: () => boolean,
): ProjectedText {
  let sentences: Sentences | undefined;
  let isAnalysisLost = false;
  const insertions = planInsertions(text, fileName, imports, () => {
    const analysis = analyseWritten(text, fileName, imports);
    sentences = analysis && ownSentences(analysis);
    isAnalysisLost = analysis === undefined;
    return analysis;
  });
  const writtenSentences = (): Sentences => {
    sentences ??= readsRewrittenText() ? sentencesOnOwnTree(text, fileName, imports) : [];
    return sentences ?? [];
  };
  return { projection: new Projection(text, insertions, writtenSentences), isAnalysisLost };
}
