import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { renderAllIndexes } from '../scripts/gen-example-registry.js';

describe('the example indexes match what scripts/gen-example-registry.ts writes', () => {
  it('renders the three indexes', () => {
    expect(renderAllIndexes().size).toBe(3);
  });

  it('each checked-in index equals a fresh render', () => {
    for (const [file, text] of renderAllIndexes()) {
      expect(readFileSync(file, 'utf8'), file).toBe(text);
    }
  });
});
