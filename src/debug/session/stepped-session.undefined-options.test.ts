import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { startDebugSession } from '../session.js';

const SOURCE = `"use typeshade";
export function f(a: f32): f32 {
  const first = a * 2.;
  const second = first + 1.;
  return second;
}
`;

describe('a breakpoint whose file is undefined reads as a breakpoint with no file', () => {
  const { module } = compile(SOURCE);
  const line = SOURCE.split('\n').findIndex((l) => l.includes('const second'));
  const pause = (file: string | undefined): unknown => {
    const s = startDebugSession(module, 'f', [1], {
      stopOnEntry: false,
      breakpoints: [file === undefined ? { line, file } : { line }],
    });
    return { reason: s.pause?.reason, line: s.pause?.span.line };
  };

  it('stops where the breakpoint with no file stops', () => {
    expect(pause(undefined)).toEqual({ reason: 'breakpoint', line });
  });

  it('a file that names another file does not stop, so the member is read', () => {
    const s = startDebugSession(module, 'f', [1], {
      stopOnEntry: false,
      breakpoints: [{ line, file: 'other.shade.ts' }],
    });
    expect(s.pause?.reason).not.toBe('breakpoint');
  });
});
