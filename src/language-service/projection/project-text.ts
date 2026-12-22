import type { ImportHooks } from '../../compiler/ts/link.js';
import { unlessNotInitialized } from '../../compiler/ts/program/not-initialized.js';
import { planInsertions, Projection } from '../projection.js';
import { analyseWritten, ownSentences } from './written-analysis.js';

export function projectText(
  text: string,
  fileName: string,
  imports: ImportHooks,
  readsRewrittenText: () => boolean,
): Projection {
  let sentences: ReturnType<typeof ownSentences> | undefined;
  const analyse = (): ReturnType<typeof analyseWritten> => {
    const analysis = analyseWritten(text, fileName, imports);
    sentences = ownSentences(analysis);
    return analysis;
  };
  const insertions = planInsertions(text, fileName, imports, analyse);
  const analysedSentences = (): ReturnType<typeof ownSentences> =>
    unlessNotInitialized(
      () => ownSentences(analyse()),
      () => [],
    );
  return new Projection(text, insertions, () =>
    readsRewrittenText() ? (sentences ?? analysedSentences()) : [],
  );
}
