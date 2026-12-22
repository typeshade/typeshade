import type { ImportHooks } from '../../compiler/ts/link.js';
import { planInsertions, Projection } from '../projection.js';
import { analyseWritten, ownSentences } from './written-analysis.js';

export function projectText(text: string, fileName: string, imports: ImportHooks): Projection {
  let sentences: ReturnType<typeof ownSentences> | undefined;
  const analyse = (): ReturnType<typeof analyseWritten> => {
    const analysis = analyseWritten(text, fileName, imports);
    sentences = ownSentences(analysis);
    return analysis;
  };
  const insertions = planInsertions(text, fileName, imports, analyse);
  return new Projection(text, insertions, () => sentences ?? ownSentences(analyse()));
}
