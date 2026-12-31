import type { Node } from 'typescript/ast';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';

export type MovedFrom = Node | Expr;

interface Move {
  readonly prefix: string;
  readonly slot?: object | undefined;
  readonly parts: readonly (Expr | Stmt)[];
  readonly temp: Expr;
  readonly statements: readonly Stmt[];
}

const compared = (o: Record<string, unknown>): string[] =>
  Object.keys(o).filter((k) => k !== 'span' && k !== 'declRef' && !k.startsWith('__'));

function sameParts(a: unknown, b: unknown, renamed: Map<string, string>): boolean {
  if (typeof a === 'string' && typeof b === 'string') return (renamed.get(a) ?? a) === b;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object')
    return Object.is(a, b);
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => sameParts(x, b[i], renamed));
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const declares = left['s'] === 'let' || left['s'] === 'var';
  if (declares && right['s'] === left['s'])
    renamed.set(left['name'] as string, right['name'] as string);
  const keys = compared(left);
  return (
    keys.length === compared(right).length &&
    keys.every((k) =>
      k === 'type' && left[k] !== undefined && right[k] !== undefined
        ? typeKey(left[k] as ShaderType) === typeKey(right[k] as ShaderType)
        : sameParts(left[k], right[k], renamed),
    )
  );
}

export class StandingMoves {
  private readonly byOrigin = new Map<MovedFrom, Move[]>();

  tempOf(
    from: MovedFrom,
    prefix: string,
    parts: readonly (Expr | Stmt)[],
    standing: readonly Stmt[],
    slot?: object,
  ): Expr | undefined {
    return this.byOrigin
      .get(from)
      ?.find(
        (move) =>
          move.prefix === prefix &&
          move.slot === slot &&
          move.statements.every((s) => standing.includes(s)) &&
          sameParts(move.parts, parts, new Map()),
      )?.temp;
  }

  record(from: MovedFrom, move: Move): void {
    const before = this.byOrigin.get(from);
    if (before === undefined) this.byOrigin.set(from, [move]);
    else before.push(move);
  }
}
