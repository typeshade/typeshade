import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { compileModule } from './oracle.js';
import type { ConsoleEvent } from './console.js';

const SOURCE = `"use typeshade";
export function f(x: f32): f32 {
  console.log(x);
  return x + 1.;
}
`;

describe('compileModule with consoleSink present and undefined reads as absent', () => {
  const m = compile(SOURCE).module;

  it('evaluates as with no consoleSink', () => {
    const absent = compileModule(m).fns.f!(2);
    const present = compileModule(m, { consoleSink: undefined }).fns.f!(2);
    expect(present).toBe(absent);
    expect(present).toBe(3);
  });

  it('a defined consoleSink still receives the event', () => {
    const events: ConsoleEvent[] = [];
    compileModule(m, { consoleSink: (e) => events.push(e) }).fns.f!(2);
    expect(events.length).toBe(1);
  });
});
