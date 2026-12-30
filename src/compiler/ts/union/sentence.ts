// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText } from '../context.js';
import { anOf, positionPhrase } from '../lower/optional-values/sentences.js';
import { isMemberPath, skipParens } from '../lower/optional-values/bindings.js';
import { memberTest, type Spelling } from './test-spelling.js';
import { unionAbsence, unionMembers } from './registry.js';

export function unnarrowedUnionSentence(
  node: Expression,
  union: ShaderType,
  wanted: ShaderType | undefined,
  sourceFile: SourceFile,
  spelling: Spelling,
): string {
  const members = unionMembers(union)!;
  const name = nameIn(node, sourceFile);
  const head = headOf(node, union, wanted, sourceFile);
  const tests = (wanted === undefined ? members : [wanted])
    .map((m) => memberTest(members, m, name, spelling, (unionAbsence(union) & 2) !== 0))
    .filter((t): t is string => t !== undefined);
  if (tests.length === 0) {
    return (
      `${head} TypeScript has no test that tells these members apart, so the value stays a ` +
      `"${authorTypeText(union)}".`
    );
  }
  return `${head} ${noteOf(name)}${tests.map((t) => `"if (${t})"`).join(' or ')}.`;
}

export function absentUnionSentence(
  node: Expression,
  union: ShaderType,
  sourceFile: SourceFile,
): string {
  const name = nameIn(node, sourceFile);
  const absence = unionAbsence(union);
  const test = ['!== undefined', '!== null', '!= null'][absence - 1]!;
  const head = headOf(node, union, undefined, sourceFile);
  return `${head} ${noteOf(name)}"if (${name} ${test})".`;
}

const noteOf = (name: string): string =>
  name === 'it' ? 'Take it in a const first, then test it, ' : 'Test it first, ';

function nameIn(node: Expression, sourceFile: SourceFile): string {
  const x = skipParens(node);
  return isIdentifier(x) || isMemberPath(x) ? node.getText(sourceFile) : 'it';
}

const headOf = (
  node: Expression,
  union: ShaderType,
  wanted: ShaderType | undefined,
  sourceFile: SourceFile,
): string =>
  `"${node.getText(sourceFile)}" is "${authorTypeText(union)}" here, and ` +
  `${positionPhrase(node, sourceFile)} ` +
  `${wanted === undefined ? 'one of its members' : anOf(authorTypeText(wanted))}.`;
