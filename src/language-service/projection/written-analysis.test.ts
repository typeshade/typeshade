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

  const failedOnce = new CompilerNotInitialized('failed-once');
  const tooDeep = new CompilerNotInitialized('too-deep');

  it.each([
    ['the TypeScript process is lost', lost],
    ['the compiler starts again', failedOnce],
  ])('compiles again when %s once', (_, error) => {
    const analysis = analyseWritten(TEXT, NAME, failing(error, 1))!;
    expect(
      ownSentences(analysis)
        .map((d) => d.message)
        .join(),
    ).toContain('zzz');
  });

  it.each([
    ['loses the process each time', lost],
    ['stops the compiler each time', failedOnce],
    ['nests too deeply', tooDeep],
    ['fails inside the compiler', new Error('internal')],
  ])('is absent for a text that %s, so other documents keep their answers', (_, error) => {
    expect(analyseWritten(TEXT, NAME, failing(error, Infinity))).toBeUndefined();
  });

  it('throws while the host has no compiler, so that no caller keeps an empty answer', () => {
    const error = new CompilerNotInitialized('not-initialized');
    expect(() => analyseWritten(TEXT, NAME, failing(error, Infinity))).toThrow(error);
  });
});
