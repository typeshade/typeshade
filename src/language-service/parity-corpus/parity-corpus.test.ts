import { describe, expect, it } from 'bun:test';
import { CORPUS_CAP_BYTES } from './capture.js';
import { CONSTRUCT_CLASSES } from './constructs.js';
import { ALL_FEATURES, compareSource, type ParityDifference } from './compare.js';
import { ENABLED_FEATURES } from './enabled-features.js';
import { changedAnswers, loadExpected, staleExpected, subtractExpected } from './expected.js';
import { corpusBytes, loadCorpus } from './load.js';
import { createTypeshadeLanguageService } from '../service.js';
import type { ParityServiceFactory, SourceCapture } from './types.js';

const corpus = loadCorpus();
const expected = loadExpected();

const NEVER_SAMPLED = ['math-call'];

const newService: ParityServiceFactory = (host) => createTypeshadeLanguageService(host);

const WHOLE_CORPUS_MS = 600_000;

const compared = new Map<SourceCapture, readonly ParityDifference[]>();

function differencesOf(source: SourceCapture): readonly ParityDifference[] {
  let found = compared.get(source);
  if (found === undefined) {
    found = compareSource(newService, source, corpus.valueTable);
    compared.set(source, found);
  }
  return found;
}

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
    expect<unknown>(uncovered).toEqual(NEVER_SAMPLED);
  });
});

describe('the new service against the 5.6.3 corpus', () => {
  for (const feature of ALL_FEATURES) {
    const run = it.skipIf(!ENABLED_FEATURES.includes(feature));
    run(
      `${feature}: every difference is expected, and every expected difference is real`,
      () => {
        const differences = corpus.sources.flatMap((source) =>
          differencesOf(source).filter((d) => d.feature === feature),
        );
        const listed = expected.filter((e) => e.feature === feature);
        expect(subtractExpected(differences, listed)).toEqual([]);
        expect(staleExpected(differences, listed)).toEqual([]);
        expect(changedAnswers(differences, listed)).toEqual([]);
      },
      WHOLE_CORPUS_MS,
    );
  }
});
