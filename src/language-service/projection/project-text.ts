import type { ImportHooks } from '../../compiler/ts/link.js';
import { planInsertions, Projection } from '../projection.js';
import { analyseWritten, ownSentences } from './written-analysis.js';

type Sentences = ReturnType<typeof ownSentences>;

function sentencesOnOwnTree(
  text: string,
  fileName: string,
  imports: ImportHooks,
): Sentences | undefined {
  const analysis = analyseWritten(`${text}\n`, fileName, imports);
  return analysis && ownSentences(analysis);
}

function unlessItFails<T>(use: () => T): T | undefined {
  try {
    return use();
  } catch {
    return undefined;
  }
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
    sentences ??= unlessItFails(() =>
      readsRewrittenText() ? sentencesOnOwnTree(text, fileName, imports) : [],
    );
    return sentences ?? [];
  };
  return new Projection(text, insertions, writtenSentences);
}
