import { describe, expect, it } from 'vitest';
import { CORPUS_CAP_BYTES } from './capture.js';
import { compareSource } from './compare.js';
import { corpusBytes, loadCorpus } from './load.js';
import type { ParityServiceFactory } from './types.js';

const corpus = loadCorpus();

const newService = async (): Promise<ParityServiceFactory> => {
  const { createTypeshadeLanguageService } = await import('../service.js');
  return (host) =>
    createTypeshadeLanguageService(host) as unknown as ReturnType<ParityServiceFactory>;
};

describe('the 5.6.3 parity corpus', () => {
  it('stays under the cap', () => {
    expect(corpusBytes()).toBeLessThanOrEqual(CORPUS_CAP_BYTES);
  });

  it('carries the commit and the TypeScript version of the old service', () => {
    for (const source of corpus.sources) {
      expect(source.typescript, source.id).toBe('5.6.3');
      expect(source.commit, source.id).toMatch(/^[0-9a-f]{40}$/);
    }
  });

  it('holds every example and the sources of the fixture files', () => {
    const examples = corpus.sources.filter((s) => s.kind === 'example');
    expect(examples).toHaveLength(128);
    expect(corpus.sources.some((s) => s.kind === 'fixture')).toBe(true);
  });

  it('answers every position reference from the value table', () => {
    for (const source of corpus.sources) {
      for (const document of source.documents) {
        for (const entry of document.positions) {
          for (const ref of entry.answers ?? []) {
            if (typeof ref === 'string') expect(corpus.valueTable, source.id).toHaveProperty(ref);
          }
        }
      }
    }
  });
});

describe.skip('the new service against the 5.6.3 corpus', () => {
  for (const source of corpus.sources) {
    it(source.id, async () => {
      expect(compareSource(await newService(), source, corpus.valueTable)).toEqual([]);
    });
  }
});
