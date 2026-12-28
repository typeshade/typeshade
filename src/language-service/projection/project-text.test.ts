import { describe, expect, it } from 'bun:test';
import { CompilerNotInitialized } from '../../compiler/ts/program/not-initialized.js';
import { projectText } from './project-text.js';

const TEXT = '"use typeshade";\nexport function h(v: vec2<f32>): i32 { return zzz; }\n';

describe('the sentences of the written text', () => {
  it('are absent while the compiler is stopped, and are there after it starts', () => {
    let isStopped = true;
    const projection = projectText(TEXT, '/w/a.shade.ts', {}, () => {
      if (isStopped) throw new CompilerNotInitialized('stopped');
      return true;
    });
    expect(projection.writtenSentences()).toEqual([]);
    isStopped = false;
    expect(projection.writtenSentences().map((d) => d.message)).toEqual([
      'Unknown identifier "zzz".',
    ]);
  });

  it('are not asked for when no text is rewritten', () => {
    const projection = projectText(TEXT, '/w/a.shade.ts', {}, () => false);
    expect(projection.writtenSentences()).toEqual([]);
  });
});
