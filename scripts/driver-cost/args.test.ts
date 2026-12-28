import { describe, expect, test } from 'bun:test';
import { parseArgs } from './args.js';

describe('parseArgs', () => {
  test('reads each mode', () => {
    expect(parseArgs([])).toEqual({ mode: 'gate' });
    expect(parseArgs(['--base', '../b', '--json', 'o.json'])).toEqual({
      mode: 'gate',
      base: '../b',
      json: 'o.json',
    });
    expect(parseArgs(['--passes'])).toEqual({ mode: 'passes' });
    expect(parseArgs(['--links'])).toEqual({ mode: 'links' });
  });

  test('refuses a missing value, an unknown flag and two modes', () => {
    expect(() => parseArgs(['--base'])).toThrow('needs a value');
    expect(() => parseArgs(['--fast'])).toThrow('unknown argument');
    expect(() => parseArgs(['--passes', '--links'])).toThrow('exclude each other');
  });
});
