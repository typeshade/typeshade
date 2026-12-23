// Verifies: Rule 8.23 (docs/language-design.md; traced in reqs/).

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';
import { load, type Loaded } from '../../testing/growing-load.js';

const pushingDown = (name: string, step: string): string => `
export function ${name}(n: u32): u32[] {
  const out: u32[] = []; let k: u32 = 0;
  for (let i: u32 = 0; i < n; i++) { ${step} out.push(i); }
  return out;
}`;

const readingPast = (name: string, step: string): string => `
export function ${name}(n: u32): u32[] {
  const out: u32[] = []; let s: u32 = 0;
  for (let i: u32 = 0; i < n; i++) { out.push(i + 10); }
  for (let j: u32 = 0; j < out.length; j++) { ${step} s += out[j]; }
  for (let i: u32 = 0; i < n; i++) { out.push(s); }
  return out;
}`;

const writingOn = (name: string, step: string): string => `
export function ${name}(n: u32): u32[] {
  const out: u32[] = [];
  for (let i: u32 = 0; i < n; i++) { out.push(i + 10); }
  for (let j: u32 = 0; j < out.length; j++) { ${step} out[j] = 7; }
  return out;
}`;

const SOURCE = `"use typeshade";
${pushingDown('downHere', 'if (k < 3) { k += 1; i -= 1; }')}
${pushingDown('downInArrow', 'const f = (): void => { if (k < 3) { k += 1; i -= 1; } }; f();')}
${pushingDown('downInFunction', 'function f(): void { if (k < 3) { k += 1; i -= 1; } } f();')}
${pushingDown('downInPattern', 'const f = (): void => { if (k < 3) { [i, k] = [i - 1, k + 1]; } }; f();')}
${pushingDown('readInArrow', 'const f = (): u32 => i; k += f();')}
${pushingDown('shadowInBlock', 'if (n > 9) { let i: u32 = 1; i += 1; k += i; }')}
${pushingDown('shadowInLoop', 'for (let i: u32 = 0; i < 2; i++) { i += 0; k += i; }')}
${pushingDown('shadowInArrow', 'const f = (): u32 => { let i: u32 = 1; i += 1; return i; }; k += f();')}
${writingOn('onHere', 'j += 1;')}
${writingOn('onInArrow', 'const f = (): void => { j += 1; }; f();')}
${writingOn('onInCallback', 'const g = (h: () => void): void => { h(); }; g(() => { j += 1; });')}
${readingPast('pastHere', 'j += 1;')}
${readingPast('pastInArrow', 'const f = (): void => { j += 1; }; f();')}
${readingPast('withinInArrow', 'const f = (): u32 => j; s += f();')}`;

describe('a grown array whose loop counter a function of the body writes', () => {
  let program: Loaded;
  beforeAll(async () => {
    program = await load(SOURCE);
  });
  afterAll(() => {
    program.dispose();
  });

  it('gives the compiler and the editor the same warnings, and no error', () => {
    const halves = bothHalves(SOURCE);
    expect(halves.compiler).toEqual([]);
    const warnings = halves.result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`);
    expect(halves.editor).toEqual(warnings);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.every((w) => w.startsWith('typeshade TS8070: '))).toBe(true);
  });

  it.each(['downHere', 'downInArrow', 'downInFunction', 'downInPattern'])(
    'holds every push of %s',
    async (name) => {
      const minusOne = 0xffffffff;
      const got = (await program.call[name]!(4)) as ArrayLike<number>;
      expect(Array.from(got)).toEqual([minusOne, minusOne, minusOne, 0, 1, 2, 3]);
    },
  );

  it.each(['onHere', 'onInArrow', 'onInCallback'])(
    'appends the element that %s writes at the length',
    async (name) => {
      const got = (await program.call[name]!(3)) as ArrayLike<number>;
      expect(Array.from(got)).toEqual([10, 7, 12, 7]);
    },
  );

  it.each(['pastHere', 'pastInArrow'])('refuses the read of %s past the length', async (name) => {
    await expect((async () => program.call[name]!(3))()).rejects.toThrow(
      `${name}(): "out[j]" reads index 3 of "out", whose length is 3 there.`,
    );
  });

  it.each(['shadowInBlock', 'shadowInLoop', 'shadowInArrow'])(
    'keeps the reserved capacity of %s, which writes another variable of that name',
    async (name) => {
      expect(program.made(name).growing).toBeUndefined();
      expect(program.made(name).capacity).toBeDefined();
      const got = (await program.call[name]!(3)) as ArrayLike<number>;
      expect(Array.from(got)).toEqual([0, 1, 2]);
    },
  );

  it('keeps the reserved capacity where the function only reads the counter', async () => {
    expect(program.made('readInArrow').growing).toBeUndefined();
    expect(Array.from((await program.call['readInArrow']!(3)) as ArrayLike<number>)).toEqual([
      0, 1, 2,
    ]);
    expect(Array.from((await program.call['withinInArrow']!(3)) as ArrayLike<number>)).toEqual([
      10, 11, 12, 36, 36, 36,
    ]);
  });
});
