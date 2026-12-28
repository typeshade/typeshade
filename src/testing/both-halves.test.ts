import { describe, expect, it } from 'bun:test';
import { bothTake } from './both-halves.js';

const warns = `"use typeshade";
let t: f32 = 0;
export function set() { t = 1.; }
@fragment export function fs(): vec4 { return vec4(t); }
`;

describe('bothTake with allowedWarnings', () => {
  it('takes a warning that compile() reports and that the list allows', () => {
    expect(() => bothTake(warns, { allowedWarnings: ['t is written in '] })).not.toThrow();
    expect(() => bothTake(warns)).toThrow('t is written in ');
  });

  it('still fails on a diagnostic that only the editor reports', () => {
    const unused = warns.replace('export function set', '// @ts-expect-error\nexport function set');
    expect(() => bothTake(unused, { allowedWarnings: [''] })).toThrow('typescript 2578: Unused');
  });
});
