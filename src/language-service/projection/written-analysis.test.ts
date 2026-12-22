import { describe, expect, it } from 'bun:test';
import { CompilerNotInitialized } from '../../compiler/ts/program/not-initialized.js';
import { TypeScriptProcessLost } from '../../compiler/ts/program/transport-failure.js';
import { analyseWritten, ownSentences } from './written-analysis.js';

const NAME = '/w/a.shade.ts';
const TEXT = `"use typeshade";
import { K } from "./k.shade.ts";
export function f(): f32 { return K + zzz; }
`;
const LIBRARY = '"use typeshade";\nexport const K = 2.;\n';

const failing = (error: Error, times: number) => {
  let left = times;
  return {
    readDocument: (uri: string): string | undefined => {
      if (left-- > 0) throw error;
      return uri === '/w/k.shade.ts' ? LIBRARY : undefined;
    },
  };
};

describe('the analysis of the written text', () => {
  const lost = new TypeScriptProcessLost(new Error('gone'));

  it('compiles again when the TypeScript process is lost once', () => {
    const sentences = ownSentences(analyseWritten(TEXT, NAME, failing(lost, 1)));
    expect(sentences.map((d) => d.message).join()).toContain('zzz');
  });

  it.each([
    ['a process that is lost twice', lost],
    ['a compiler that is not initialized', new CompilerNotInitialized('not-initialized')],
  ])('throws for %s, so that no caller keeps an empty answer', (_, error) => {
    expect(() => analyseWritten(TEXT, NAME, failing(error, Infinity))).toThrow(error);
  });

  it('is absent when the compiler fails on the text', () => {
    expect(analyseWritten(TEXT, NAME, failing(new Error('internal'), Infinity))).toBeUndefined();
  });
});
