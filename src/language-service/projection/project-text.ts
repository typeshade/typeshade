import type { ImportHooks } from '../../compiler/ts/link.js';
import { unlessNotInitialized } from '../../compiler/ts/program/not-initialized.js';
import { planInsertions, Projection } from '../projection.js';
import { analyseWritten, ownSentences } from './written-analysis.js';

type Sentences = ReturnType<typeof ownSentences>;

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
): Projection {
  let sentences: Sentences | undefined;
  const insertions = planInsertions(text, fileName, imports, () => {
    const analysis = analyseWritten(text, fileName, imports);
    sentences = analysis && ownSentences(analysis);
    return analysis;
  });
  const writtenSentences = (): Sentences => {
    sentences ??= readsRewrittenText() ? sentencesOnOwnTree(text, fileName, imports) : [];
    return sentences ?? [];
  };
  return new Projection(text, insertions, writtenSentences);
}
