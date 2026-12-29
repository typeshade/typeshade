// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { Node, SourceFile, Statement, SwitchStatement } from 'typescript/ast';
import { isDefaultClause, isStringLiteralLikeNode } from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { fallsIntoABody } from '../fallthrough.js';
import { peek } from '../lower/peek.js';
import { pushDiag } from '../lower/push-diag.js';
import { continuesOptionalChain } from '../lower/optional-values.js';
import { once } from '../lower/optional-values/operands.js';
import { tagsOf } from './classes.js';
import { labelsHeld, skip, switchScrutinee } from './condition.js';
import { either, heldTest } from './key-test.js';
import { refuseAbsentTest, refuseUnionUse, storedReadingOf } from './read.js';
import { unionMembers } from './registry.js';
import { noteGetterTest } from './getter-tests.js';
import { isTestable, type Held } from './held.js';

interface Label {
  readonly held: Held;
  readonly text: string;
}

interface Group {
  readonly tags: number[];
  readonly labels: Label[];
  readonly body: readonly Statement[];
}

export function lowerUnionSwitch(
  node: SwitchStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined | 'not-a-union-switch' {
  const scrutinee = switchScrutinee(node.expression);
  if (scrutinee === undefined || continuesOptionalChain(scrutinee.operand))
    return 'not-a-union-switch';
  const peeked = peek(scrutinee.operand, sourceFile, scope);
  if (unionMembers(peeked?.type) === undefined) return 'not-a-union-switch';
  const value = scope.lower.expression(scrutinee.operand, sourceFile, scope, diagnostics);
  if (value === undefined) return undefined;
  if (
    scrutinee.kind === 'field' &&
    refuseAbsentTest(value, scrutinee.operand, sourceFile, scope, diagnostics)
  )
    return undefined;
  const reading = storedReadingOf(value.type, scope);
  const settled = once(value, scrutinee.operand, sourceFile, scope, diagnostics);
  if (settled === undefined) return undefined;
  const taken = new Set<number>();
  let byKey = false;
  let labels: Label[] = [];
  const groups: Group[] = [];
  let pending: number[] = [];
  let defaultBody: readonly Statement[] | undefined;
  let refused = false;
  const refuse = (at: Node, sentence: string): void => {
    refused = true;
    pushDiag(diagnostics, sourceFile, at, sentence, TS_CODES.SWITCH_CASE);
  };
  const clauses = node.caseBlock.clauses;
  for (const [index, clause] of clauses.entries()) {
    const isDefault = isDefaultClause(clause);
    if (fallsIntoABody(clauses, index)) {
      refuse(
        isDefault ? (clause.getFirstToken(sourceFile) ?? clause) : clause.expression,
        `${isDefault ? '"default:"' : `switch case ${clause.expression.getText(sourceFile)}`} ` +
          `falls through into the next case: TypeScript runs both bodies, and WGSL runs only ` +
          `this one. End it with "break", or repeat the shared statements in each case.`,
      );
    }
    if (isDefault) {
      if (pending.length > 0 || (clause.statements.length === 0 && index < clauses.length - 1))
        refuse(
          clause,
          `"default:" shares a body with a case next to it, and WGSL has no form for sharing the ` +
            `default's. Give each its own body.`,
        );
      defaultBody = clause.statements;
      continue;
    }
    const label = skip(clause.expression);
    if (!isStringLiteralLikeNode(label)) {
      refuse(
        clause.expression,
        `A switch over a union takes string labels: the words of "typeof" or the values of a ` +
          `discriminant field.`,
      );
      continue;
    }
    const held = labelsHeld(scrutinee, [label.text], reading);
    byKey ||= held.may !== held.sure;
    labels.push({ held, text: label.text });
    const fresh = tagsOf(held.may, reading.count).filter((t) => !taken.has(t));
    for (const t of fresh) taken.add(t);
    pending.push(...fresh);
    if (clause.statements.length === 0) continue;
    groups.push({ tags: pending, labels, body: clause.statements });
    pending = [];
    labels = [];
  }
  if (labels.length > 0) groups.push({ tags: pending, labels, body: [] });
  const name = scrutinee.kind === 'field' ? scrutinee.name : '';
  const written = groups.flatMap((g) => g.labels.map((l) => l.text));
  if (!isTestable(name, written, reading)) {
    refuseUnionUse(value, scrutinee.operand, sourceFile, scope, diagnostics);
    return undefined;
  }
  if (scrutinee.kind === 'field') noteGetterTest(value, name, scrutinee.operand, sourceFile, scope);
  if (refused) return undefined;
  const indexLit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
  const scrut: Expr = byKey
    ? groups.reduceRight<Expr>(
        (rest, g, index) => ({
          op: 'select',
          type: u32T,
          cond: either(
            g.labels.map((l) => heldTest(settled, l.held, { name, value: l.text }, false, scope)),
          ),
          ifTrue: indexLit(index),
          ifFalse: rest,
        }),
        indexLit(groups.length),
      )
    : { op: 'member', type: u32T, base: settled, field: 'tag' };
  const lowerBody = (statements: readonly Statement[]): Stmt[] => {
    const body = scope.lower.statements(statements, sourceFile, scope, diagnostics);
    if (body.length > 0 && body[body.length - 1]!.s === 'break') body.pop();
    return body;
  };
  scope.enterSwitch();
  scope.push();
  try {
    return {
      s: 'switch',
      scrut,
      cases: groups
        .map((g, index) => ({ values: byKey ? [index] : g.tags, body: g.body }))
        .filter((g) => g.values.length > 0)
        .map((g) => ({ values: g.values, body: lowerBody(g.body) })),
      defaultBody: defaultBody === undefined ? undefined : lowerBody(defaultBody),
    };
  } finally {
    scope.pop();
    scope.exitSwitch();
  }
}
