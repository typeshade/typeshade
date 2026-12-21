import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { accuracyOf } from './determinism.js';

const PINNED: Readonly<Record<string, unknown>> = JSON.parse(
  readFileSync(new URL('./determinism.accuracy-table.json', import.meta.url), 'utf8'),
);

describe('the accuracy tables of accuracyOf', () => {
  it('pins at least one row of each table', () => {
    for (const op of [
      '/',
      'sin',
      'pow',
      'mat * vec',
      'bitcast',
      'textureSample',
      'textureGather',
    ]) {
      expect(Object.keys(PINNED)).toContain(op);
    }
  });

  it.each(Object.entries(PINNED))('answers %s with its pinned accuracy', (op, expected) => {
    expect<unknown>(accuracyOf(op)).toStrictEqual(expected === null ? undefined : expected);
  });
});
