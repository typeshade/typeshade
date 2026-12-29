// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isTypeOfExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { isMemberPath, skipParens } from '../lower/optional-values/bindings.js';
import { pathKey } from './condition.js';
import { fullMask } from './classes.js';
import { mayWriteUnseen } from './unseen-writes.js';
import { singleTag, tagMaskAt } from './flow.js';
import {
  absentTagOf,
  unionAbsence,
  unionMembers,
  unionSlotName,
  unionTagCount,
} from './registry.js';
import { absentUnionSentence, unnarrowedUnionSentence } from './sentence.js';
import type { StructField } from '../../../core/ir/nodes.js';
import { keysOf } from '../key-types.js';
import type { Reading } from './held.js';
import type { Spelling } from './test-spelling.js';
import { heldKeysOf } from '../structs/narrowed-keys.js';

const fieldOf = (scope: LoweringScope, struct: string, field: string): StructField | undefined =>
  scope.structByName(struct)?.fields.find((f) => f.name === field);

export const readingOf = (union: ShaderType, scope: LoweringScope): Reading => ({
  members: unionMembers(union)!,
  count: unionTagCount(union),
  undefinedTag: absentTagOf(union, 'undefined'),
  nullTag: absentTagOf(union, 'null'),
  extendsStruct: (d: string, b: string) => scope.extendsStruct(d, b),
  keysOfField: (struct: string, field: string) => heldKeysOf(fieldOf(scope, struct, field)),
});

export const storedReadingOf = (union: ShaderType, scope: LoweringScope): Reading => ({
  ...readingOf(union, scope),
  keysOfField: (struct: string, field: string) => keysOf(fieldOf(scope, struct, field)?.type),
});

export const spellingOf = (scope: LoweringScope): Spelling => ({
  isClass: (name) =>
    scope.classOrigins().some((c) => c.decl.name === name && c.spelling === 'class'),
  discriminant: (name) => {
    for (const f of scope.structByName(name)?.fields ?? []) {
      const keys = heldKeysOf(f);
      if (keys?.length === 1) return { name: f.name, key: keys[0]! };
    }
    return undefined;
  },
});

function testsTheTag(node: Expression): boolean {
  let at: Node = node;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const p = at.parent;
  return (
    isTypeOfExpression(p) ||
    (isBinaryExpression(p) &&
      p.operatorToken.kind === SyntaxKind.InstanceOfKeyword &&
      p.left === at)
  );
}

export function tagsLeft(
  union: ShaderType,
  node: Expression,
  scope: LoweringScope,
): number | undefined {
  const x = skipParens(node);
  if (unionMembers(union) === undefined || !(isIdentifier(x) || isMemberPath(x))) return undefined;
  const key = pathKey(x);
  if (key === undefined) return undefined;
  const reading = readingOf(union, scope);
  const mask = tagMaskAt(x, key, reading);
  return mask === fullMask(reading.count) || singleTag(mask) !== undefined
    ? mask
    : tagMaskAt(x, key, reading, (regions) => mayWriteUnseen(x, key, regions));
}

export function narrowedMember(
  value: Expr,
  node: Expression,
  scope: LoweringScope,
): Expr | undefined {
  const members = unionMembers(value.type);
  if (members === undefined || testsTheTag(node)) return undefined;
  const mask = tagsLeft(value.type, node, scope);
  const tag = mask === undefined ? undefined : singleTag(mask);
  if (tag === undefined || tag >= members.length) return undefined;
  return { op: 'member', type: members[tag]!, base: value, field: unionSlotName(tag) };
}

export function settleUnionRead(
  value: Expr | undefined,
  node: Expression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (value === undefined || unionMembers(value.type) === undefined) return value;
  const narrowed = narrowedMember(value, node, scope);
  if (narrowed !== undefined) return narrowed;
  const members = unionMembers(value.type)!;
  if (
    contextual === undefined ||
    unionMembers(contextual) !== undefined ||
    !members.some((m) => typeKey(m) === typeKey(contextual))
  )
    return value;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    unnarrowedUnionSentence(node, value.type, contextual, sourceFile, spellingOf(scope)),
    TS_CODES.TYPE_MISMATCH,
  );
  return undefined;
}

export function refuseAbsentTest(
  value: Expr,
  operand: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const access = operand.parent;
  if (isPropertyAccessExpression(access) && access.questionDotToken !== undefined) return false;
  const mayBeAbsent = unionMembers(value.type) !== undefined && unionAbsence(value.type) !== 0;
  if (!mayBeAbsent || tagsLeft(value.type, operand, scope) !== undefined) return false;
  const sentence = absentUnionSentence(operand, value.type, sourceFile);
  pushDiag(diagnostics, sourceFile, operand, sentence, TS_CODES.TYPE_MISMATCH);
  return true;
}

export function refuseUnionUse(
  value: Expr | undefined,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (value === undefined || unionMembers(value.type) === undefined) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    unnarrowedUnionSentence(node, value.type, undefined, sourceFile, spellingOf(scope)),
    TS_CODES.TYPE_MISMATCH,
  );
  return true;
}
