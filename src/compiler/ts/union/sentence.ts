// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Expression, SourceFile } from 'typescript/ast';
import { isElementAccessExpression, isIdentifier } from 'typescript/ast/is';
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
  const written = node.getText(sourceFile);
  const x = skipParens(node);
  const name = isIdentifier(x) || isMemberPath(x) ? written : 'it';
  const head =
    `"${written}" is "${authorTypeText(union)}" here, and ${positionPhrase(node, sourceFile)} ` +
    `${wanted === undefined ? 'one of its members' : anOf(authorTypeText(wanted))}.`;
  const tests = (wanted === undefined ? members : [wanted])
    .map((m) => memberTest(members, m, name, spelling, (unionAbsence(union) & 2) !== 0))
    .filter((t): t is string => t !== undefined);
  if (tests.length === 0) {
    return (
      `${head} TypeScript has no test that tells these members apart, so the value stays a ` +
      `"${authorTypeText(union)}".`
    );
  }
  const note = isElementAccessExpression(x)
    ? 'Take it in a const first, then test it, '
    : 'Test it first, ';
  return `${head} ${note}${tests.map((t) => `"if (${t})"`).join(' or ')}.`;
}
