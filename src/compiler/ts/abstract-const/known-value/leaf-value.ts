import type { Expression, Node, SourceFile } from 'typescript/ast';
import type { Reading } from '../reading.js';
import { writtenNumber } from '../written-syntax.js';
import type { Held } from './stores.js';
import { I32_MINIMUM, scalar, type Value } from './value.js';

export interface ValueReads {
  readonly readingsFrom: (e: Expression) => readonly Reading[];
  readonly constNumber: (e: Expression) => number | undefined;
  readonly declarationOf: (name: string, at: Node) => Node | undefined;
  readonly writtenTypeText: (d: Held, sf: SourceFile) => string | undefined;
}

const holdsBits = (x: Reading, n: Expression): boolean =>
  !x.unknown &&
  !x.unproven &&
  !x.agreeing &&
  Number.isInteger(x.u32) &&
  x.u32 >= I32_MINIMUM &&
  x.u32 <= (x.tree || writtenNumber(n) !== undefined ? 4294967295 : 2147483647);

export function leafValue(n: Expression, reads: ValueReads): Value {
  const xs = reads.readingsFrom(n);
  if (xs.length > 0) {
    const bits = xs[0]!.u32 | 0;
    return xs.every((x) => holdsBits(x, n) && (x.u32 | 0) === bits)
      ? scalar('number', bits)
      : undefined;
  }
  const c = reads.constNumber(n);
  return c !== undefined && c === (c | 0) ? scalar('number', c) : undefined;
}
