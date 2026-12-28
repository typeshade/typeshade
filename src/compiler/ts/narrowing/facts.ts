import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import { isBinaryExpression, isPrefixUnaryExpression } from 'typescript/ast/is';
import { isUndefinedLiteral, optionalTestOperand } from '../optional/syntax.js';
import { storesAt } from './clearing.js';
import { skipParens } from './paths.js';
import { clearingPlaces } from './clearing-places.js';
import {
  afterStores,
  eitherStates,
  NO_FACTS,
  refined,
  sameStates,
  type Facts,
  type States,
  type Tracked,
} from './state.js';

function afterOperand(
  facts: ReadonlyMap<Tracked, States>,
  operand: Expression,
  sourceFile: SourceFile,
): ReadonlyMap<Tracked, States> {
  if (facts.size === 0) return facts;
  let after = facts;
  for (const place of clearingPlaces(operand, sourceFile))
    after = afterStores(after, () => storesAt(place, sourceFile), place);
  return afterStores(after, () => storesAt(operand, sourceFile), undefined);
}

export function factsOf(
  e: Expression,
  trackedOf: (e: Expression) => Tracked | null,
  sourceFile: SourceFile,
): Facts {
  const facts = (at: Expression): Facts => factsOf(at, trackedOf, sourceFile);
  const x = skipParens(e);
  if (isPrefixUnaryExpression(x) && x.operator === SyntaxKind.ExclamationToken) {
    const inner = facts(x.operand);
    return { t: inner.f, f: inner.t };
  }
  if (isBinaryExpression(x)) {
    const k = x.operatorToken.kind;
    if (k === SyntaxKind.AmpersandAmpersandToken) {
      const a = facts(x.left);
      const b = facts(x.right);
      const t = new Map(afterOperand(a.t, x.right, sourceFile));
      for (const [tr, n] of b.t) t.set(tr, refined(t.get(tr), n));
      const f = new Map<Tracked, States>();
      for (const [tr, n] of a.f)
        if (sameStates(b.f.get(tr), n)) f.set(tr, eitherStates(n, b.f.get(tr)!));
      return { t, f };
    }
    if (k === SyntaxKind.BarBarToken) {
      const a = facts(x.left);
      const b = facts(x.right);
      const f = new Map(afterOperand(a.f, x.right, sourceFile));
      for (const [tr, n] of b.f) f.set(tr, refined(f.get(tr), n));
      const t = new Map<Tracked, States>();
      for (const [tr, n] of a.t)
        if (sameStates(b.t.get(tr), n)) t.set(tr, eitherStates(n, b.t.get(tr)!));
      return { t, f };
    }
    const equality = k === SyntaxKind.EqualsEqualsEqualsToken || k === SyntaxKind.EqualsEqualsToken;
    const inequality =
      k === SyntaxKind.ExclamationEqualsEqualsToken || k === SyntaxKind.ExclamationEqualsToken;
    if (equality || inequality) {
      const operand = optionalTestOperand(x);
      const tested = operand === undefined ? undefined : skipParens(operand);
      if (tested !== undefined) {
        const t = trackedOf(tested);
        if (t !== null) {
          const loose =
            k === SyntaxKind.EqualsEqualsToken || k === SyntaxKind.ExclamationEqualsToken;
          const absent = loose
            ? 3
            : isUndefinedLiteral(x.left) || isUndefinedLiteral(x.right)
              ? 1
              : 2;
          const whenTrue = new Map([[t, { states: equality ? absent : 7 ^ absent }]]);
          const whenFalse = new Map([[t, { states: equality ? 7 ^ absent : absent }]]);
          return { t: whenTrue, f: whenFalse };
        }
      }
    }
  }
  return NO_FACTS;
}
