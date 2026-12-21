// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { startDebugSession } from './session.js';

const PROGRAM = (name: string): string => `"use typeshade";
export function k(a: array<f32>, out: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    let ${name} = a[i] * 2.;
    out[i] = ${name} + 1.;
  }
}`;

describe('a kernel local that has the name of an entry name is paused and watched by its authored name (Rule 3.2, #2139)', () => {
  for (const name of ['_k', '_p', '_c', '_live']) {
    it(`${name}: the frame holds the authored name and a watch of it evaluates`, () => {
      const r = compile(PROGRAM(name));
      expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      const session = startDebugSession(r.module, 'k', [
        [1, 2],
        [0, 0],
      ]);
      for (let step = 0; step < 6 && !session.done; step++) session.stepOver();
      const frame = session.pause!.frames[0]!;
      expect([...frame.locals.keys()]).toContain(name);
      expect([...frame.locals.keys()].filter((n) => n.startsWith(`${name}_`))).toEqual([]);
      const held = frame.locals.get(name);
      expect(held).toBe(4);
      expect<unknown>(session.evaluate(name).value).toBe(held);
      expect(session.evaluate(`${name} + 1.`).value).toBe(5);
    });
  }
});
