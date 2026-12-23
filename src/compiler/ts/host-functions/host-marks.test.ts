// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { packModule } from '../pack.js';
import { bothTake } from '../../../testing/both-halves.js';

const SOURCE = `"use typeshade";
declare function hf(x: f32): f32;
declare const g: extern<f32>;
function twice(x: f32): f32 { return hf(hf(x)) * g; }
@fragment export function fs(q: location<0, f32>): location<0, vec4> { return vec4(twice(q)); }
`;

describe('the key a host symbol has while the module is lowered', () => {
  it('is in neither the module nor its packed form', () => {
    const { module } = bothTake(SOURCE, {
      allowedWarnings: ['Backend emit failed: the module needs host symbols'],
    }).result;
    for (const value of [module, packModule(module, { ir: true })]) {
      const text = JSON.stringify(value);
      expect(text).toContain('"hf"');
      expect(text).not.toContain('\u2063');
    }
  });
});
