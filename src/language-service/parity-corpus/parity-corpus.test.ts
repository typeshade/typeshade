import { describe, expect, it } from 'vitest';
import { CORPUS_CAP_BYTES } from './capture.js';
import { CONSTRUCT_CLASSES } from './constructs.js';
import { ALL_FEATURES, compareSource, type ParityDifference } from './compare.js';
import { ENABLED_FEATURES } from './enabled-features.js';
import { loadExpected, staleExpected, subtractExpected } from './expected.js';
import { corpusBytes, loadCorpus } from './load.js';
import type { ParityServiceFactory } from './types.js';

const corpus = loadCorpus();
const expected = loadExpected();

const NEVER_SAMPLED = ['math-call'];

const newService = async (): Promise<ParityServiceFactory> => {
  // Why: service.ts does not import until the session task (LS-1) lands; that task makes this a static import.
  const { createTypeshadeLanguageService } = await import('../service.js');
  return (host) => createTypeshadeLanguageService(host);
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

  it('reaches every construct class but the known gaps', () => {
    const reached = new Set(
      corpus.sources.flatMap((s) =>
        s.documents.flatMap((d) => d.positions.flatMap((p) => p.classes.split(','))),
      ),
    );
    const uncovered = CONSTRUCT_CLASSES.filter((name) => !reached.has(name));
    expect(uncovered).toEqual(NEVER_SAMPLED);
  });
});

describe('the new service against the 5.6.3 corpus', () => {
  for (const feature of ALL_FEATURES) {
    const run = it.skipIf(!ENABLED_FEATURES.includes(feature));
    run(
      `${feature}: every difference is expected, and every expected difference is real`,
      async () => {
        const factory = await newService();
        const differences: ParityDifference[] = [];
        for (const source of corpus.sources) {
          differences.push(...compareSource(factory, source, corpus.valueTable, [feature]));
        }
        const listed = expected.filter((e) => e.feature === feature);
        expect(subtractExpected(differences, listed)).toEqual([]);
        expect(staleExpected(differences, listed)).toEqual([]);
      },
    );
  }
});
