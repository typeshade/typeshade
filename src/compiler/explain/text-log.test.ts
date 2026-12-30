import { describe, expect, it } from 'bun:test';
import { logLines } from './text-log.js';
import { visibleJson } from './visible.js';

const HEAD = '    log of the driver, with the lines and names of the emitted GLSL:';

describe('the log of a driver in the text (change 0232, rules 10 to 12)', () => {
  it('makes control characters, sequences and marks of direction visible', () => {
    const log = "ERROR: 0:3: '\u001b[31m\u009b2J\u0007\u202ex\u2066\rb\ta' </script>\r\n\0";
    expect(logLines(log)).toEqual([
      HEAD,
      String.raw`      ERROR: 0:3: '\u{1b}[31m\u{9b}2J\u{7}\u{202e}x\u{2066}\u{d}b\u{9}a' </script>`,
    ]);
  });

  it('prints 20 lines and counts the rest', () => {
    const lines = logLines(Array.from({ length: 1000 }, (_, i) => `line ${String(i)}`).join('\n'));
    expect(lines).toHaveLength(22);
    expect(lines[20]).toBe('      line 19');
    expect(lines[21]).toBe('      … and 980 more lines; --format json gives all');
  });

  it('prints 300 characters of a line, an escape whole, and counts the rest', () => {
    expect(logLines('한'.repeat(300))[1]).toBe(`      ${'한'.repeat(300)}`);
    expect(logLines('a'.repeat(301))[1]).toBe(`      ${'a'.repeat(300)} … and 1 more character`);
    expect(logLines(`${'a'.repeat(297)}\u001bbc`)[1]).toBe(
      `      ${'a'.repeat(297)} … and 3 more characters`,
    );
  });

  it('names an error inside the text that the command put in', () => {
    const inside = "ERROR: 1:2: 'x' : undeclared\nERROR: 0:7: 'y' : undeclared";
    expect(logLines(inside).at(-1)).toBe(
      '    a place that starts with "1:" is in the text that the command put in for the host, ' +
        'and not in the emitted GLSL',
    );
    expect(logLines("ERROR: 0:1: 'x'")).toHaveLength(2);
  });

  it('keeps the value of a JSON text and leaves no mark in it', () => {
    const value = { log: 'a\u202e\u009b\u007f\n\t한\u{e0041}' };
    const json = JSON.stringify(value, null, 2);
    expect(visibleJson(json)).toMatch(/^[\n\x20-\x7e한]+$/);
    expect(JSON.parse(visibleJson(json))).toEqual(value);
  });
});
