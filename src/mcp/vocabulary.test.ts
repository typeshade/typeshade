import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { SHADE_DTS } from '../language-service/ambient.js';
import { readDeclarations } from './vocabulary.js';

function parseDeclarations(dts: string) {
  const functions = new Map<string, string[]>();
  const constants = new Map<string, string[]>();
  const math = new Map<string, string[]>();
  const file = parseSourceFile('shade.d.ts', dts);
  const add = (map: Map<string, string[]>, name: Node, node: Node, before = ''): void => {
    const text = before + node.getText(file);
    const oneLine = text.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/,? \)/g, ')');
    map.set(name.getText(file), [...(map.get(name.getText(file)) ?? []), oneLine]);
  };
  for (const statement of file.statements) {
    if (isFunctionDeclaration(statement) && statement.name) {
      add(functions, statement.name, statement);
    } else if (isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        add(constants, d.name, d, 'declare const ');
      }
    } else if (isInterfaceDeclaration(statement) && statement.name.text === 'MathObject') {
      for (const member of statement.members) {
        const { name } = member as { name?: Node };
        if (name) add(math, name, member, 'Math.');
      }
    }
  }
  return { functions, constants, math };
}

describe('the declarations of the ambient library', () => {
  const read = readDeclarations(SHADE_DTS);

  it('are the ones TypeScript reads from the same text', () => {
    const expected = parseDeclarations(SHADE_DTS);
    for (const map of ['functions', 'constants', 'math'] as const) {
      expect(expected[map].size, map).toBeGreaterThan(10);
      expect([...read[map]], map).toEqual([...expected[map]]);
    }
  });

  it('are one line each, overloads in order', () => {
    expect(read.functions.get('mix')?.length).toBeGreaterThan(1);
    expect([...read.functions.values()].flat().filter((text) => text.includes('\n'))).toEqual([]);
  });
});
