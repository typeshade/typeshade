import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { ceilingOf, ceilingsOf, parseGateOutput } from './bake-bundle-ceiling.js';

const SAMPLE = `typeshade/runtime: 377 modules, none of the compiler; 183170 bytes minified and gzipped (floor 17600, budget 183170); scan: 567345 bytes read, none of new Function, Function(, eval( and import(
typeshade/runtime split keep.js: 16733 gzip bytes (entry)
typeshade/runtime split: initial 52437, deferred 132253, aggregate 184690 gzip bytes; 5 assets scanned
typeshade/emit: 265 modules, none of the compiler; 127025 bytes minified and gzipped (floor 44200, budget 127025); scan: 407401 bytes read
typeshade/emit split: initial 127025, deferred 0, aggregate 127025 gzip bytes; 1 assets scanned
`;

describe('bake-bundle-ceiling', () => {
  it('parses the numbers of each bundle from the gate output', () => {
    expect(parseGateOutput(SAMPLE, ['typeshade/runtime', 'typeshade/emit'])).toEqual({
      'typeshade/runtime': { bytes: 183170, split: { initial: 52437, total: 184690 } },
      'typeshade/emit': { bytes: 127025, split: { initial: 127025, total: 127025 } },
    });
  });

  it('throws when a bundle has no numbers', () => {
    expect(() => parseGateOutput(SAMPLE, ['typeshade/fuse'])).toThrow('typeshade/fuse');
  });

  it('computes floor(measured * 1.03)', () => {
    expect(ceilingOf(183170)).toBe(188665);
    expect(ceilingOf(100)).toBe(103);
    expect(ceilingsOf({ a: { bytes: 127025, split: { initial: 52437, total: 184690 } } })).toEqual({
      a: { bytes: 130835, split: { initial: 54010, total: 190230 } },
    });
  });

  it('agrees with the recorded file when the file holds the gate output of its reference', () => {
    const file = JSON.parse(readFileSync('scripts/bundle-ceiling.json', 'utf8')) as {
      measured: Parameters<typeof ceilingsOf>[0];
      ceilings: unknown;
    };
    expect<unknown>(ceilingsOf(file.measured)).toEqual(file.ceilings);
  });
});
