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
    const analysis = analyseWritten(TEXT, NAME, failing(lost, 1))!;
    const messages = ownSentences(analysis).map((d) => d.message);
    expect(messages.join()).toContain('zzz');
  });

  it.each([
    ['loses the process each time', lost],
    ['stops the compiler', new CompilerNotInitialized('stopped')],
    ['nests too deeply', new CompilerNotInitialized('too-deep')],
    ['fails inside the compiler', new Error('internal')],
  ])('is absent for a text that %s, so other documents keep their answers', (_, error) => {
    expect(analyseWritten(TEXT, NAME, failing(error, Infinity))).toBeUndefined();
  });

  it('throws while the host has no compiler, so that no caller keeps an empty answer', () => {
    const error = new CompilerNotInitialized('not-initialized');
    expect(() => analyseWritten(TEXT, NAME, failing(error, Infinity))).toThrow(error);
  });
});
