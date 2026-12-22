import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import { parseSourceFile } from '../program/source-file.js';
import { fileRunTable, forgetRunState, nodeRunSet, nodeRunTable } from './run-state.js';

const TEXT = 'const a = 1;\n';

describe('the state of one run on a source file', () => {
  it('is forgotten for that file when its next run begins, and kept for every other file', () => {
    const one = parseSourceFile('one.ts', TEXT);
    const other = parseSourceFile('other.ts', TEXT);
    const files = fileRunTable<string>();
    const nodes = nodeRunTable<Node, string>();
    const seen = nodeRunSet<Node>();
    const [inOne, inOther] = [one.statements[0]!, other.statements[0]!];
    files.set(one, 'one');
    files.set(other, 'other');
    nodes.set(inOne, 'one');
    nodes.set(inOther, 'other');
    seen.add(inOne);
    seen.add(inOther);
    forgetRunState(one);
    expect([files.get(one), nodes.get(inOne), nodes.has(inOne), seen.has(inOne)]).toEqual([
      undefined,
      undefined,
      false,
      false,
    ]);
    expect([files.get(other), nodes.get(inOther), seen.has(inOther)]).toEqual([
      'other',
      'other',
      true,
    ]);
  });
});
