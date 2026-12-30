import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import { parseSourceFile } from '../program/source-file.js';
import { bodyTable, inBody } from './body-notes.js';
import { forgetRunState } from './run-state.js';

describe('a note of one body on a node', () => {
  const file = parseSourceFile('one.ts', 'const a = 1;\n');
  const node = file.statements[0]!;

  it('is not changed by a body that is lowered inside it', () => {
    const notes = bodyTable<Node, string | undefined>();
    inBody('g_f32', [], () => {
      notes.set(node, 'number');
      inBody('g_bool', [], () => {
        expect(notes.get(node)).toBeUndefined();
        notes.set(node, 'boolean');
      });
      expect(notes.get(node)).toBe('number');
    });
  });

  it('is read by a function inside the body, whose own note comes first', () => {
    const notes = bodyTable<Node, string | undefined>();
    inBody('g', [], () => notes.set(node, 'outer'));
    inBody('g_inner', ['g'], () => {
      expect(notes.get(node)).toBe('outer');
      notes.set(node, undefined);
      expect(notes.get(node)).toBeUndefined();
    });
  });

  it('outside every body is read by each body, and goes when the next run begins', () => {
    const notes = bodyTable<Node, string>();
    notes.set(node, 'file');
    expect(inBody('g', [], () => notes.get(node))).toBe('file');
    forgetRunState(file);
    expect(inBody('g', [], () => notes.get(node))).toBeUndefined();
  });
});
