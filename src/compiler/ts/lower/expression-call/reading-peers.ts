import type { Expression } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { isAbstractRead, twoReadingsOf } from '../../abstract-const.js';
import { isKindlessBitwise, readingsOf } from '../../lit-coerce.js';
import { statesType } from '../../written-literal.js';
import { absPeerKey } from './args.js';

export const READINGS_SENSITIVE: ReadonlySet<string> = new Set([
  'min',
  'max',
  'clamp',
  'abs',
  'sign',
]);

export const peerKeysOf = (
  args: readonly Expr[],
  written: readonly Expression[],
  builtin: string,
  scope: LoweringScope,
): (string | undefined)[] =>
  args.map((a, i) =>
    readingsOf(a, (n) => scope.resolveIr(n)) === undefined &&
    twoReadingsOf(written[i]!) === undefined &&
    (a.op !== 'lit' || statesType(written[i]!)) &&
    !isAbstractRead(written[i]!) &&
    !isKindlessBitwise(a)
      ? absPeerKey(a, written[i]!, builtin)
      : undefined,
  );
