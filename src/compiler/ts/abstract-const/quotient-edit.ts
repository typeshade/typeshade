import { isBinaryExpression } from 'typescript/ast/is';
import type { BinaryExpression, Expression, Node } from 'typescript/ast';
import {
  declaredIntegerReads,
  readAsI32Bits,
  writtenConversionReads,
} from './converting-readers.js';
import { constant, integerDivision, runtime } from './edited-quotient.js';
import { integerOf, provenNonZero } from './number-of.js';
import { readingsFrom } from '../abstract-const.js';
import { plainUnproven, provenDiffering } from './reading.js';
import { VALUE_BUILTINS } from './builtin-readings.js';
import { givesBack } from './same-tree.js';
import { skipParenNodes } from './written-syntax.js';

interface QuotientRefusal {
  readonly node: Expression;
  readonly operation: Node;
  readonly operator: string;
  readonly readings: { readonly ts: number; readonly unproven?: boolean };
}

const DIVISIONS = new Set(['/', '/=']);

const RANGE = { i32: [-2147483648, 2147483647], u32: [0, 4294967295] } as const;

function editedValue(
  r: QuotientRefusal,
  type: 'u32' | 'i32',
  declared: boolean,
): number | undefined {
  if (r.readings.unproven === true || !Number.isFinite(r.readings.ts)) return undefined;
  const value = type === 'i32' ? r.readings.ts | 0 : r.readings.ts >>> 0;
  return declared && value !== r.readings.ts ? undefined : value;
}

const treeIsDividend = (division: BinaryExpression, r: QuotientRefusal): boolean =>
  skipParenNodes(division.left) === skipParenNodes(r.node);

function changesTheValue(r: QuotientRefusal, type: 'u32' | 'i32'): boolean {
  if (!VALUE_BUILTINS.has(r.operator)) return false;
  return readingsFrom(r.node).some(
    (x) =>
      plainUnproven(x) ||
      (provenDiffering(x) &&
        (x.signed === true || (type === 'i32' ? x.ts | 0 : x.ts >>> 0) !== x.ts)),
  );
}

export function editKeepsQuotient(
  r: QuotientRefusal,
  type: 'u32' | 'i32',
  declared: boolean,
): boolean {
  if (!declared && givesBack(r.node, type, r.readings.unproven)) return false;
  if (changesTheValue(r, type)) return false;
  if (!DIVISIONS.has(r.operator) || !isBinaryExpression(r.operation)) return true;
  const division = r.operation;
  const left = treeIsDividend(division, r);
  const value = editedValue(r, type, declared);
  const other = integerOf(left ? division.right : division.left);
  if (value !== undefined && other !== undefined) {
    const exact = left ? value / other : other / value;
    const [low, high] = RANGE[type];
    if (Number.isInteger(exact) && exact >= low && exact <= high) return true;
  }
  if (declared || r.operator !== '/') return false;
  const held = value ?? integerOf(r.node);
  const tree =
    held === undefined ? runtime(type) : constant(type === 'i32' ? held | 0 : held >>> 0, type);
  const peer =
    other === undefined ? runtime(type) : constant(type === 'i32' ? other | 0 : other >>> 0, type);
  const edited = integerDivision(left ? tree : peer, left ? peer : tree, type, () =>
    provenNonZero(division.right),
  );
  if (edited === undefined) return false;
  if (writtenConversionReads(division)) return true;
  if (type === 'i32' && readAsI32Bits(division)) return true;
  return !edited.wraps && declaredIntegerReads(division);
}
