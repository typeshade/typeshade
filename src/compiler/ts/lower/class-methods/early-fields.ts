import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isExpressionStatement,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { emittedMemberName } from '../../class-names/member-names.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { isFieldFunction, memberNameOf } from '../../structs/field-function.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import type { BaseConstructors } from './base-constructors.js';
import type { ClassChain, EarlyField } from './constructor-reach.js';
import { pushDiag } from './push-diag.js';

const nameOf = (cls: CollectedStruct): string => cls.classNode?.name?.text ?? cls.decl.name;

const assignsField = (node: Node, field: string): boolean =>
  isBinaryExpression(node) &&
  node.operatorToken.kind === SyntaxKind.EqualsToken &&
  isPropertyAccessExpression(node.left) &&
  node.left.expression.kind === SyntaxKind.ThisKeyword &&
  node.left.name.text === field;

const assignsWithin = (node: Node, field: string): boolean =>
  assignsField(node, field) || node.forEachChild((child) => assignsWithin(child, field)) === true;

function assignedBefore({ at, field, by }: EarlyField): boolean {
  const body = by?.node.body;
  if (body === undefined || !isBlock(body)) return false;
  return body.statements.some(
    (s) => s.end <= at.pos && isExpressionStatement(s) && assignsField(s.expression, field),
  );
}

function fieldOwner(chain: ClassChain, level: number, field: string): CollectedStruct {
  const emitted = emittedMemberName(field);
  const owners = chain
    .slice(0, level)
    .filter((cls) => declaredFieldsOf(cls).some((f) => f.name === emitted));
  return owners.at(-1)!;
}

function setsAfterSuper(owner: CollectedStruct, field: string): boolean {
  const { fieldInits = [], paramProps = [], ctor } = owner.members ?? {};
  return (
    fieldInits.some((f) => f.name === emittedMemberName(field)) ||
    paramProps.includes(field) ||
    (ctor?.body !== undefined && assignsWithin(ctor.body, field))
  );
}

function fieldSentence(early: EarlyField, chain: ClassChain, level: number): string | undefined {
  const { field, by, use } = early;
  const base = nameOf(chain[level]!);
  const owner = fieldOwner(chain, level, field);
  const own = nameOf(owner);
  const reader =
    by === undefined ? 'A function called here' : `"${nameOf(chain[by.depth]!)}.${by.member}"`;
  const remedy =
    `Move the call out of "${base}", to the constructor of "${own}" after "super(...)", or ` +
    `declare "${field}" in "${base}".`;
  if (use === 'set') {
    return setsAfterSuper(owner, field)
      ? undefined
      : `${reader} writes "this.${field}" while the constructor of "${base}" runs, and the ` +
          `declaration of "${field}" in "${own}" then sets it to undefined in JavaScript. ${remedy}`;
  }
  return assignedBefore(early)
    ? undefined
    : `${reader} reads "this.${field}" while the constructor of "${base}" runs, before "${own}" ` +
        `gives "${field}" a value: JavaScript reads undefined there. ${remedy}`;
}

export function reportEarlyFields(
  { chain, reachOf, runsOnTarget }: BaseConstructors,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  reported: Set<string>,
): void {
  const say = (at: Node, message: string): void => {
    const key = `early-field:${at.pos}`;
    if (reported.has(key)) return;
    reported.add(key);
    pushDiag(diagnostics, sourceFile, at, message);
  };
  for (let level = 1; level < chain.length; level++) {
    const { earlyFields, members } = reachOf(level);
    for (const early of earlyFields) {
      const message = fieldSentence(early, chain, level);
      if (message !== undefined) say(early.at, message);
    }
    if (!runsOnTarget(level)) continue;
    for (const { node, member, depth } of members) {
      if (depth >= level || !isFieldFunction(node)) continue;
      const own = nameOf(chain[depth]!);
      const base = nameOf(chain[level]!);
      say(
        memberNameOf(node),
        `The constructor of "${base}" calls "this.${member}" before "${own}" gives the field ` +
          `"${member}" its function. Write "${member}" as a method, "${member}(…) { … }".`,
      );
    }
  }
}
