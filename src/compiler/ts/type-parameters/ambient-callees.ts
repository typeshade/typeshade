import type { Expression } from 'typescript/ast';
import { isIdentifier, isPropertyAccessExpression } from 'typescript/ast/is';
import { BIT_BUILTINS, builtinCalleeNames, PACKED_DOTS } from '../builtin-names.js';
import { MATH_EXPAND_ALIAS, MATH_FN_ALIAS, MATH_FN_ARITY } from '../math-alias.js';
import { EXPAND_ARITY } from '../math-expand.js';
import { SCALAR_CAST } from '../numeric.js';
import { isUnboundName } from '../written-context.js';
import { declarationAt, type Scopes } from './scopes.js';

type Counts = readonly number[];

const own = <T>(of: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(of, key) ? of[key] : undefined;

function countsOfMath(member: string): Counts | undefined {
  const expanded = own(MATH_EXPAND_ALIAS, member);
  if (expanded !== undefined) {
    const [fewest, most] = EXPAND_ARITY[expanded];
    return Array.from({ length: most - fewest + 1 }, (_, i) => fewest + i);
  }
  const id = own(MATH_FN_ALIAS, member);
  return id === undefined ? undefined : countsOfFunction(id);
}

function countsOfFunction(name: string): Counts | undefined {
  if (name === 'atan') return [1, 2];
  if (name === 'select') return [3];
  if (name === 'quantizeToF16' || own(SCALAR_CAST, name) || own(BIT_BUILTINS, name)) return [1];
  if (own(PACKED_DOTS, name)) return [2];
  const arity = own(MATH_FN_ARITY, name);
  return arity === undefined ? undefined : [arity];
}

export interface Builtin {
  readonly name: string;
  readonly counts: Counts;
}

export function builtinCalled(callee: Expression, scopes: Scopes): Builtin | undefined {
  const isAmbient = (name: string): boolean =>
    declarationAt(scopes, name, callee, 'value') === undefined;
  if (isIdentifier(callee)) {
    const { text } = callee;
    if (!builtinCalleeNames().includes(text) || !isAmbient(text) || isUnboundName(callee))
      return undefined;
    const counts = countsOfFunction(text);
    return counts && { name: text, counts };
  }
  if (!isPropertyAccessExpression(callee) || !isIdentifier(callee.expression)) return undefined;
  const { expression } = callee;
  if (expression.text !== 'Math' || !isAmbient('Math') || isUnboundName(expression))
    return undefined;
  const counts = countsOfMath(callee.name.text);
  return counts && { name: `Math.${callee.name.text}`, counts };
}
