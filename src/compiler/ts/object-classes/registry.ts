import type { Node, ObjectLiteralExpression, SourceFile } from 'typescript/ast';
import type { StructField } from '../../../core/ir/nodes.js';
import { shareIntegerReads } from '../abstract-const/integer-reads.js';
import type { ValueFacts } from '../binding-model.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';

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
  readonly node: ObjectLiteralExpression;
  readonly name: string;
  readonly fields: readonly StructField[];
  readonly captures: readonly LiteralCapture[];
  readonly chosenF32: ReadonlySet<string>;
  readonly localFunctions: ReadonlyMap<string, string> | undefined;
}

type Table = WeakMap<SourceFile, Map<string, LiteralClass>>;

const known: Table = fileRunTable();
const wanted: Table = fileRunTable();

function entriesOf(table: Table, sourceFile: SourceFile): Map<string, LiteralClass> {
  const found = table.get(sourceFile) ?? new Map<string, LiteralClass>();
  table.set(sourceFile, found);
  return found;
}

const namesByOwner = nodeRunTable<ObjectLiteralExpression, Map<string, string>>();

const plainName = (node: ObjectLiteralExpression): string => `ObjectLiteral_${String(node.pos)}`;

export function literalClassName(node: ObjectLiteralExpression, owner: string): string {
  const names = namesByOwner.get(node) ?? new Map<string, string>();
  namesByOwner.set(node, names);
  const first = plainName(node);
  const name =
    names.get(owner) ?? (names.size === 0 ? first : `ObjectLiteralIn_${owner}_${String(node.pos)}`);
  names.set(owner, name);
  return name;
}

export const knownLiteralClasses = (sourceFile: SourceFile): Iterable<LiteralClass> =>
  entriesOf(known, sourceFile).values();

const inferredCells = (literal: LiteralClass): string =>
  literal.captures
    .filter((c) => c.facts.inferred !== undefined)
    .map((c) => (c.cell === undefined ? '' : `${c.field}:${typeKey(c.cell)}`))
    .join();

const sameShape = (a: LiteralClass, b: LiteralClass): boolean =>
  inferredCells(a) === inferredCells(b) &&
  a.fields.length === b.fields.length &&
  a.chosenF32.size === b.chosenF32.size &&
  [...a.chosenF32].every((name) => b.chosenF32.has(name)) &&
  a.fields.every(
    (f, i) => f.name === b.fields[i]!.name && typeKey(f.type) === typeKey(b.fields[i]!.type),
  );

export function wantLiteralClass(sourceFile: SourceFile, wish: LiteralClass): void {
  const have = entriesOf(known, sourceFile).get(wish.name);
  if (have !== undefined && sameShape(have, wish)) {
    for (const c of wish.captures) {
      const before = have.captures.find((h) => h.decl === c.decl);
      shareIntegerReads(c.facts.abstract, before?.facts.abstract);
    }
    entriesOf(known, sourceFile).set(wish.name, wish);
    return;
  }
  entriesOf(wanted, sourceFile).set(wish.name, wish);
}

export function settleLiteralClasses(sourceFile: SourceFile): boolean {
  const asked = entriesOf(wanted, sourceFile);
  if (asked.size === 0) return false;
  const have = entriesOf(known, sourceFile);
  for (const [name, wish] of asked) have.set(name, wish);
  asked.clear();
  return true;
}

export const literalClassByName = (
  sourceFile: SourceFile,
  name: string,
): LiteralClass | undefined => entriesOf(known, sourceFile).get(name);

export function literalClassShown(sourceFile: SourceFile, name: string): string {
  const literal = literalClassByName(sourceFile, name);
  return literal === undefined ? name : plainName(literal.node);
}

export function holdsLiteralOfOwnCopy(
  sourceFile: SourceFile,
  types: Iterable<ShaderType>,
): boolean {
  const made = [known, wanted].flatMap((t) => [...entriesOf(t, sourceFile).values()]);
  return [...types].map(typeKey).some((text) => {
    const held = made.filter((c) => text.includes(c.name));
    return held.some((c) =>
      held.some((d) => d.node === c.node && d.name !== c.name && d.name.includes(c.name)),
    );
  });
}

export function capturesByField(
  sourceFile: SourceFile,
): ReadonlyMap<string, ReadonlyMap<string, Node>> {
  const literals = [known, wanted].flatMap((t) => [...entriesOf(t, sourceFile).values()]);
  return new Map(literals.map((l) => [l.name, new Map(l.captures.map((c) => [c.field, c.decl]))]));
}
