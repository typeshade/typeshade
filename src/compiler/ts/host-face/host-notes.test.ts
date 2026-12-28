import { describe, expect, it } from 'bun:test';
import { hostFace } from '../host-face.js';

const SOURCE = `"use typeshade";
declare function hf(x: f32): f32;
@fragment export function fs(q: location<0, f32>): location<0, vec4> { return vec4(hf(q)); }
`;

const UNKNOWN = SOURCE.replace('hf(q)', 'zz(q)');

describe('the note for a symbol the host supplies', () => {
  for (const fileName of ['a.shade.ts', '/p/a.shade.ts']) {
    it(`names "${fileName}" as an error of the same call does`, () => {
      const names = (source: string): (string | undefined)[] =>
        hostFace(source, { fileName }).diagnostics.map((d) => d.fileName);
      expect(names(SOURCE)).toEqual([fileName]);
      expect(names(UNKNOWN)).toEqual([fileName]);
    });
  }
});
