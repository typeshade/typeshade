import type { Node, ObjectLiteralExpression, SourceFile } from 'typescript/ast';
import type { StructField } from '../../../core/ir/nodes.js';
import { shareIntegerReads } from '../abstract-const/integer-reads.js';
import type { ValueFacts } from '../binding-model.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface LiteralCapture {
  readonly field: string;
  readonly name: string;
  readonly decl: Node;
  readonly facts: ValueFacts;
  readonly cell?: ShaderType;
  readonly cellOfConst?: { readonly writableThrough: boolean };
  readonly copyOfShared?: boolean;
}

export interface LiteralClass {
  readonly name: string;
  readonly fields: readonly StructField[];
  readonly captures: readonly LiteralCapture[];
  readonly localFunctions: ReadonlyMap<string, string> | undefined;
}

type Table = WeakMap<SourceFile, Map<ObjectLiteralExpression, LiteralClass>>;

const known: Table = fileRunTable();
const wanted: Table = fileRunTable();

function entriesOf(
  table: Table,
  sourceFile: SourceFile,
): Map<ObjectLiteralExpression, LiteralClass> {
  const found = table.get(sourceFile) ?? new Map<ObjectLiteralExpression, LiteralClass>();
  table.set(sourceFile, found);
  return found;
}

export const literalClassName = (node: ObjectLiteralExpression): string =>
  `ObjectLiteral_${String(node.pos)}`;

export const knownLiteralClasses = (
  sourceFile: SourceFile,
): ReadonlyMap<ObjectLiteralExpression, LiteralClass> => entriesOf(known, sourceFile);

export function knownLiteralClass(
  sourceFile: SourceFile,
  node: ObjectLiteralExpression,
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
  sourceFile: SourceFile,
  node: ObjectLiteralExpression,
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

export function settleLiteralClasses(sourceFile: SourceFile): boolean {
  const asked = entriesOf(wanted, sourceFile);
  if (asked.size === 0) return false;
  const have = entriesOf(known, sourceFile);
  for (const [node, wish] of asked) have.set(node, wish);
  asked.clear();
  return true;
}

export function literalClassByName(sourceFile: SourceFile, name: string): LiteralClass | undefined {
  for (const literal of entriesOf(known, sourceFile).values())
    if (literal.name === name) return literal;
  return undefined;
}

export function capturesByField(
  sourceFile: SourceFile,
): ReadonlyMap<string, ReadonlyMap<string, Node>> {
  const literals = [known, wanted].flatMap((t) => [...entriesOf(t, sourceFile).values()]);
  return new Map(literals.map((l) => [l.name, new Map(l.captures.map((c) => [c.field, c.decl]))]));
}
