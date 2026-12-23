import { describe, expect, it, spyOn } from 'bun:test';
import { linkProgram } from '../link.js';
import { generated, observed, PROGRAMS } from './differential-link.fixture.js';
import type { Files } from './differential-link.fixture.js';
import * as localBinding from './local-binding.js';
import * as queriedNames from './queried-names.js';

const linked = (files: Files) =>
  linkProgram([{ fileName: '/w/main.shade.ts', text: files['/w/main.shade.ts']! }], {
    readDocument: (fileName) => files[fileName],
  });

function reference(files: Files) {
  const spies = [
    spyOn(localBinding, 'createLocalBinding').mockImplementation(() => () => false),
    spyOn(queriedNames, 'namesToQuery').mockImplementation(queriedNames.everyName),
    spyOn(queriedNames, 'mayReferTo').mockImplementation(() => true),
  ];
  try {
    return observed(linked(files));
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}

describe('a link that asks the checker for fewer names (Rule 3.9)', () => {
  it.each(Object.entries(PROGRAMS))('links %s as when it asks for every name', (_, files) => {
    expect(observed(linked(files))).toEqual(reference(files));
  });

  it('links 600 generated programs as when it asks for every name', () => {
    let readable = 0;
    for (let seed = 0; seed < 600; seed++) {
      const files = generated(seed);
      const found = linked(files);
      if (!found.fatal) readable++;
      expect({ seed, result: observed(found) }).toEqual({ seed, result: reference(files) });
    }
    expect(readable).toBeGreaterThan(550);
  }, 300_000);
});
