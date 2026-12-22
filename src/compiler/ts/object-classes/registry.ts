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
  readonly node: ts.ObjectLiteralExpression;
  readonly name: string;
  readonly fields: readonly StructField[];
  readonly captures: readonly LiteralCapture[];
  readonly localFunctions: ReadonlyMap<string, string> | undefined;
}

type Table = WeakMap<ts.SourceFile, Map<string, LiteralClass>>;

const known: Table = new WeakMap();
const wanted: Table = new WeakMap();

function entriesOf(table: Table, sourceFile: ts.SourceFile): Map<string, LiteralClass> {
  const found = table.get(sourceFile) ?? new Map<string, LiteralClass>();
  table.set(sourceFile, found);
  return found;
}

const namesByOwner = new WeakMap<ts.ObjectLiteralExpression, Map<string, string>>();

const plainName = (node: ts.ObjectLiteralExpression): string => `ObjectLiteral_${String(node.pos)}`;

export function literalClassName(node: ts.ObjectLiteralExpression, owner: string): string {
  const names = namesByOwner.get(node) ?? new Map<string, string>();
  namesByOwner.set(node, names);
  const first = plainName(node);
  const name =
    names.get(owner) ?? (names.size === 0 ? first : `ObjectLiteralIn_${owner}_${String(node.pos)}`);
  names.set(owner, name);
  return name;
}

export const knownLiteralClasses = (sourceFile: ts.SourceFile): Iterable<LiteralClass> =>
  entriesOf(known, sourceFile).values();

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

export function wantLiteralClass(sourceFile: ts.SourceFile, wish: LiteralClass): void {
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

export function settleLiteralClasses(sourceFile: ts.SourceFile): boolean {
  const asked = entriesOf(wanted, sourceFile);
  if (asked.size === 0) return false;
  const have = entriesOf(known, sourceFile);
  for (const [name, wish] of asked) have.set(name, wish);
  asked.clear();
  return true;
}

export const literalClassShown = (sourceFile: ts.SourceFile, name: string): string => {
  const literal = entriesOf(known, sourceFile).get(name);
  return literal === undefined ? name : plainName(literal.node);
};

export const literalClassByName = (
  sourceFile: ts.SourceFile,
  name: string,
): LiteralClass | undefined => entriesOf(known, sourceFile).get(name);

export function holdsLiteralOfOwnCopy(
  sourceFile: ts.SourceFile,
  types: Iterable<ShaderType>,
): boolean {
  const made = [
    ...entriesOf(known, sourceFile).values(),
    ...entriesOf(wanted, sourceFile).values(),
  ];
  return [...types].map(typeKey).some((text) => {
    const held = made.filter((c) => text.includes(c.name));
    return held.some((c) =>
      held.some((d) => d.node === c.node && d.name !== c.name && d.name.includes(c.name)),
    );
  });
}

export function capturesByField(
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, ReadonlyMap<string, ts.Node>> {
  const literals = [known, wanted].flatMap((t) => [...entriesOf(t, sourceFile).values()]);
  return new Map(literals.map((l) => [l.name, new Map(l.captures.map((c) => [c.field, c.decl]))]));
}
