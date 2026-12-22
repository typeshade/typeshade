import { describe, expect, it } from 'bun:test';
import { programNameOf } from './program-name.js';

describe('programNameOf', () => {
  it.each([
    ['/w/a.shade.ts', '/w/a.shade.ts'],
    ['C:/w/a.shade.ts', 'C:/w/a.shade.ts'],
    ['C:\\w\\a.shade.ts', 'C:/w/a.shade.ts'],
    ['file:///w/a.shade.ts', 'file:///w/a.shade.ts'],
    ['a.shade.ts', '/host/a.shade.ts'],
    ['src/a.mts', '/host/src/a.mts'],
    ['untitled:Untitled-1', '/host/untitled/Untitled-1.ts'],
    ['/w/shader.js', '/w/shader.js.ts'],
    ['/w/shader.tsx', '/w/shader.tsx.ts'],
  ])('names %s as %s', (hostName, programName) => {
    expect(programNameOf(hostName)).toBe(programName);
  });

  it('names one host name one program name', () => {
    expect(programNameOf('untitled:Untitled-1')).toBe(programNameOf('untitled:Untitled-1'));
  });

  it('keeps two host names that differ apart', () => {
    expect(programNameOf('a.ts')).not.toBe(programNameOf('b.ts'));
  });
});
