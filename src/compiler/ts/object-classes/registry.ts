import type { Node, ObjectLiteralExpression, SourceFile } from 'typescript/ast';
import type { StructField } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface LiteralCapture {
  readonly field: string;
  readonly name: string;
  readonly decl: Node;
  readonly cell?: ShaderType;
  readonly cellOfConst?: { readonly writableThrough: boolean };
  readonly copyOfShared?: boolean;
}

export interface LiteralClass {
  readonly name: string;
  readonly fields: readonly StructField[];
  readonly captures: readonly LiteralCapture[];
  readonly chosenF32: ReadonlySet<string>;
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

const sameShape = (a: LiteralClass, b: LiteralClass): boolean =>
  a.fields.length === b.fields.length &&
  a.chosenF32.size === b.chosenF32.size &&
  [...a.chosenF32].every((name) => b.chosenF32.has(name)) &&
  a.fields.every(
    (f, i) => f.name === b.fields[i]!.name && typeKey(f.type) === typeKey(b.fields[i]!.type),
  );

export function wantLiteralClass(
  sourceFile: SourceFile,
  node: ObjectLiteralExpression,
  wish: LiteralClass,
): void {
  const have = entriesOf(known, sourceFile).get(node);
  if (have !== undefined && sameShape(have, wish)) return;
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
