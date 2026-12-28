// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { judge } from './lexical-oracle.js';
import { shadowedProgram } from './shadowed-programs.js';

const SEEDS = 40;

const PROGRAMS = [
  { shape: 'functions', kernel: false, refused: 0, checked: 3609 },
  { shape: 'kernels', kernel: true, refused: 10, checked: 1616 },
];

describe('each name a statement reads has at its pause the value JavaScript gives it (Rule 3.2)', () => {
  for (const { shape, kernel, refused, checked } of PROGRAMS) {
    it(`holds over ${String(SEEDS)} shadowed ${shape}`, () => {
      const got = { refused: 0, checked: 0, wrong: [] as string[] };
      for (let seed = 0; seed < SEEDS; seed++) {
        const program = shadowedProgram(seed, kernel);
        const verdict = judge(program);
        if (verdict.refused) got.refused++;
        got.checked += verdict.checked;
        const first = verdict.wrong.slice(0, 4).join('\n');
        if (first) got.wrong.push(`seed ${String(seed)}\n${program.source}${first}`);
      }
      expect(got).toEqual({ refused, checked, wrong: [] });
    }, 240_000);
  }
});
