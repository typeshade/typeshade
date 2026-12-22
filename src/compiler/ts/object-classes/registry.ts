import type ts from 'typescript';
import type { StructField } from '../../../core/ir/nodes.js';
import { shareIntegerReads } from '../abstract-const/integer-reads.js';
import type { ValueFacts } from '../binding-model.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';

export interface LiteralCapture {
  readonly field: string;
  readonly name: string;
  readonly decl: ts.Node;
  readonly facts: ValueFacts;
  readonly cell?: ShaderType;
  readonly cellOfConst?: { readonly writableThrough: boolean };
}

export interface LiteralClass {
  readonly name: string;
  readonly fields: readonly StructField[];
  readonly captures: readonly LiteralCapture[];
  readonly localFunctions: ReadonlyMap<string, string> | undefined;
}

type Table = WeakMap<ts.SourceFile, Map<ts.ObjectLiteralExpression, LiteralClass>>;

const known: Table = new WeakMap();
const wanted: Table = new WeakMap();

function entriesOf(
  table: Table,
  sourceFile: ts.SourceFile,
): Map<ts.ObjectLiteralExpression, LiteralClass> {
  const found = table.get(sourceFile) ?? new Map<ts.ObjectLiteralExpression, LiteralClass>();
  table.set(sourceFile, found);
  return found;
}

export const literalClassName = (node: ts.ObjectLiteralExpression): string =>
  `ObjectLiteral_${String(node.pos)}`;

export const knownLiteralClasses = (
  sourceFile: ts.SourceFile,
): ReadonlyMap<ts.ObjectLiteralExpression, LiteralClass> => entriesOf(known, sourceFile);

export function knownLiteralClass(
  sourceFile: ts.SourceFile,
  node: ts.ObjectLiteralExpression,
): LiteralClass | undefined {
  return entriesOf(known, sourceFile).get(node);
}

const inferredCells = (literal: LiteralClass): string =>
  literal.captures
    .filter((c) => c.facts.inferred !== undefined)
    .map((c) => (c.cell === undefined ? '' : `${c.field}:${typeKey(c.cell)}`))
    .join();

const sameShape = (a: LiteralClass, b: LiteralClass): boolean =>
  inferredCells(a) === inferredCells(b) &&
  a.fields.length === b.fields.length &&
  a.fields.every(
    (f, i) => f.name === b.fields[i]!.name && typeKey(f.type) === typeKey(b.fields[i]!.type),
  );

export function wantLiteralClass(
  sourceFile: ts.SourceFile,
  node: ts.ObjectLiteralExpression,
  wish: LiteralClass,
): void {
  const have = entriesOf(known, sourceFile).get(node);
  if (have !== undefined && sameShape(have, wish)) {
    for (const c of wish.captures) {
      const before = have.captures.find((h) => h.decl === c.decl);
      shareIntegerReads(c.facts.abstract, before?.facts.abstract);
    }
    entriesOf(known, sourceFile).set(node, wish);
    return;
  }
  entriesOf(wanted, sourceFile).set(node, wish);
}

export function settleLiteralClasses(sourceFile: ts.SourceFile): boolean {
  const asked = entriesOf(wanted, sourceFile);
  if (asked.size === 0) return false;
  const have = entriesOf(known, sourceFile);
  for (const [node, wish] of asked) have.set(node, wish);
  asked.clear();
  return true;
}

export function literalClassByName(
  sourceFile: ts.SourceFile,
  name: string,
): LiteralClass | undefined {
  for (const literal of entriesOf(known, sourceFile).values())
    if (literal.name === name) return literal;
  return undefined;
}

export function capturesByField(
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, ReadonlyMap<string, ts.Node>> {
  const literals = [known, wanted].flatMap((t) => [...entriesOf(t, sourceFile).values()]);
  return new Map(literals.map((l) => [l.name, new Map(l.captures.map((c) => [c.field, c.decl]))]));
}
