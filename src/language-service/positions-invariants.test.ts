import { describe, expect, it } from 'bun:test';
import { ScriptKind } from 'typescript/ast';
import type { SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import {
  clampPosition,
  clampSpan,
  nodeAtPosition,
  offsetAt,
  positionAt,
  rangeForSpan,
  spanForRange,
  touchingNodeAtPosition,
  wordSpan,
} from './positions.js';

const LF = 'ab\ncde\n\nf';
const CRLF = 'ab\r\ncde\r\n\r\nf';

function parse(text: string): SourceFile {
  return parseSourceFile('a.ts', text, ScriptKind.TS);
}

describe('clampPosition', () => {
  it('clamps the line into the first and the last line', () => {
    const file = LF;
    expect(clampPosition(file, -5, 0).line).toBe(0);
    expect(clampPosition(file, 99, 0).line).toBe(3);
  });

  it('clamps the character into the line, never counting a line terminator', () => {
    for (const text of [LF, CRLF]) {
      const file = text;
      expect(clampPosition(file, 0, 99)).toEqual({ line: 0, character: 2 });
      expect(clampPosition(file, 1, 99)).toEqual({ line: 1, character: 3 });
      expect(clampPosition(file, 2, 99)).toEqual({ line: 2, character: 0 });
      expect(clampPosition(file, 3, 99)).toEqual({ line: 3, character: 1 });
      expect(clampPosition(file, 1, -4)).toEqual({ line: 1, character: 0 });
    }
  });
});

describe('offsetAt and positionAt', () => {
  it('never throws for a position outside the file, and lands at the end of the clamped line', () => {
    for (const text of [LF, CRLF, '']) {
      const file = text;
      expect(() => offsetAt(file, { line: 99, character: 99 })).not.toThrow();
      expect(offsetAt(file, { line: 99, character: 99 })).toBe(text.length);
      expect(offsetAt(file, { line: -1, character: -1 })).toBe(0);
    }
    const file = CRLF;
    expect(offsetAt(file, { line: 0, character: 99 })).toBe(2);
  });

  it('clamps an offset before the start and past the end of the source', () => {
    const file = CRLF;
    expect(positionAt(file, -3)).toEqual({ line: 0, character: 0 });
    expect(positionAt(file, 999)).toEqual(positionAt(file, CRLF.length));
    expect(positionAt(file, CRLF.length)).toEqual({ line: 3, character: 1 });
  });

  it('reads a CRLF source and an LF source of the same lines as the same positions', () => {
    const lf = LF;
    const crlf = CRLF;
    expect(positionAt(crlf, CRLF.indexOf('de'))).toEqual(positionAt(lf, LF.indexOf('de')));
    expect(offsetAt(crlf, { line: 1, character: 2 })).toBe(CRLF.indexOf('cde') + 2);
  });
});

describe('spans and ranges', () => {
  it('round-trips a span through a range on a CRLF source', () => {
    const file = CRLF;
    const span = { start: CRLF.indexOf('cde'), length: 3 };
    expect(spanForRange(file, rangeForSpan(file, span))).toEqual(span);
  });

  it('gives a reversed range the length 0, never a negative one', () => {
    const file = LF;
    const span = spanForRange(file, {
      start: { line: 1, character: 2 },
      end: { line: 0, character: 0 },
    });
    expect(span.length).toBe(0);
  });

  it('clamps a span into the source and keeps its end at or after its start', () => {
    const file = LF;
    expect(clampSpan(file, -4, 100)).toEqual({ start: 0, length: LF.length });
    expect(clampSpan(file, 3, 100)).toEqual({ start: 3, length: LF.length - 3 });
    expect(clampSpan(file, 100, 5)).toEqual({ start: LF.length, length: 0 });
    expect(clampSpan(file, 2, -9).length).toBe(0);
  });
});

describe('wordSpan', () => {
  it('takes letters, digits, underscores and the at sign, and stops at anything else', () => {
    const source = 'x + @vertex_2.y';
    expect(wordSpan(source, source.indexOf('vertex') + 2)).toEqual({ start: 4, length: 9 });
    expect(wordSpan(source, 0)).toEqual({ start: 0, length: 1 });
    expect(wordSpan(source, 2)).toEqual({ start: 2, length: 0 });
  });
});

describe('touchingNodeAtPosition at the end of a name', () => {
  const SOURCE = 'let kk = foo+1 ; return\n';

  it('answers for a name whose last character is just before the caret, whatever follows', () => {
    const file = parse(SOURCE);
    for (const name of ['kk', 'foo']) {
      const end = SOURCE.indexOf(name) + name.length;
      const node = touchingNodeAtPosition(file, end);
      expect(isIdentifier(node) && node.text).toBe(name);
    }
  });

  it('leaves a keyword end and a punctuation end to nodeAtPosition', () => {
    const file = parse(SOURCE);
    for (const end of [
      SOURCE.indexOf('let') + 3,
      SOURCE.indexOf('+') + 1,
      SOURCE.indexOf(';') + 1,
    ]) {
      expect(touchingNodeAtPosition(file, end)).toBe(nodeAtPosition(file, end));
    }
  });

  it('never answers for a name from a position inside the name that follows it', () => {
    const file = parse('a.bc');
    const node = touchingNodeAtPosition(file, 3);
    expect(isIdentifier(node) && node.text).toBe('bc');
  });
});

describe('the line starts of a text', () => {
  it('answers 20000 positions of a 3000 line text in well under a second', () => {
    const text = Array.from({ length: 3000 }, (_, i) => `const v${i} = ${i};`).join('\n');
    const started = performance.now();
    for (let i = 0; i < 20000; i++) positionAt(text, (i * 37) % text.length);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('breaks a line at U+2028 and U+2029 and clamps before them', () => {
    const text = 'ab\u2028cd\u2029ef';
    expect(positionAt(text, 3)).toEqual({ line: 1, character: 0 });
    expect(positionAt(text, 6)).toEqual({ line: 2, character: 0 });
    expect(clampPosition(text, 0, 99)).toEqual({ line: 0, character: 2 });
  });
});
