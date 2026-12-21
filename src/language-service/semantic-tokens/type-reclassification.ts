import type { Identifier } from "typescript/ast";
import { isUnionType, SignatureKind, TypeFlags } from "typescript/sync";
import type { Type } from "typescript/sync";
import type { ProgramView } from "../session/program-view.js";
import { isCallee } from "./access-position.js";
import type { SymbolTokenKind } from "./token-kinds.js";

const NEVER_CALLABLE =
  TypeFlags.StringLike |
  TypeFlags.NumberLike |
  TypeFlags.BigIntLike |
  TypeFlags.BooleanLike |
  TypeFlags.ESSymbolLike |
  TypeFlags.Void |
  TypeFlags.Undefined |
  TypeFlags.Null |
  TypeFlags.Never |
  TypeFlags.Any |
  TypeFlags.Unknown;

const RECLASSIFIED: ReadonlySet<SymbolTokenKind> = new Set([
  "variable",
  "property",
  "parameter",
]);

interface Shape {
  readonly constructible: boolean;
  readonly callable: boolean;
  readonly hasProperties: boolean;
}

function mayHaveSignatures(type: Type): boolean {
  return (type.flags & NEVER_CALLABLE) === 0;
}

function membersOf(
  view: ProgramView,
  types: readonly Type[],
): Map<number, readonly Type[]> {
  const unions = types.filter(isUnionType);
  const lists = view.api.batch(...unions.map((union) => union.getTypes.gen()));
  return new Map(unions.map((union, index) => [union.id, lists[index]!]));
}

function shapesOf(
  view: ProgramView,
  types: readonly Type[],
): Map<number, Shape> {
  const { checker, api } = view;
  const open = types.filter(mayHaveSignatures);
  const signatures = api.batch(
    ...open.flatMap((type) => [
      checker.getSignaturesOfType.gen(type, SignatureKind.Construct),
      checker.getSignaturesOfType.gen(type, SignatureKind.Call),
    ]),
  );
  const callable = open.filter(
    (_, index) => signatures[index * 2 + 1]!.length > 0,
  );
  const properties = api.batch(
    ...callable.map((type) => checker.getPropertiesOfType.gen(type)),
  );
  const hasProperties = new Map(
    callable.map((type, index) => [type.id, properties[index]!.length > 0]),
  );
  const shapes = new Map<number, Shape>();
  open.forEach((type, index) => {
    shapes.set(type.id, {
      constructible: signatures[index * 2]!.length > 0,
      callable: signatures[index * 2 + 1]!.length > 0,
      hasProperties: hasProperties.get(type.id) ?? false,
    });
  });
  return shapes;
}

function reclassified(
  kind: SymbolTokenKind,
  identifier: Identifier,
  type: Type,
  members: ReadonlyMap<number, readonly Type[]>,
  shapes: ReadonlyMap<number, Shape>,
): SymbolTokenKind {
  const parts = [type, ...(members.get(type.id) ?? [])];
  const anyPart = (test: (shape: Shape) => boolean): boolean =>
    parts.some((part) => {
      const shape = shapes.get(part.id);
      return shape !== undefined && test(shape);
    });
  if (kind !== "parameter" && anyPart((shape) => shape.constructible))
    return "class";
  if (
    (anyPart((shape) => shape.callable) &&
      !anyPart((shape) => shape.hasProperties)) ||
    isCallee(identifier)
  ) {
    return kind === "property" ? "method" : "function";
  }
  return kind;
}

export function reclassifyByType(
  view: ProgramView,
  identifiers: readonly Identifier[],
  kinds: readonly (SymbolTokenKind | undefined)[],
): (SymbolTokenKind | undefined)[] {
  const open = identifiers.flatMap((_, index) => {
    const kind = kinds[index];
    return kind !== undefined && RECLASSIFIED.has(kind) ? [index] : [];
  });
  const types = view.checker.getTypeAtLocation(
    open.map((index) => identifiers[index]!),
  );
  const unique = [...new Map(types.map((type) => [type.id, type])).values()];
  const members = membersOf(view, unique);
  const everyType = [
    ...new Map(
      [...unique, ...[...members.values()].flat()].map((type) => [
        type.id,
        type,
      ]),
    ).values(),
  ];
  const shapes = shapesOf(view, everyType);
  const result = [...kinds];
  open.forEach((index, order) => {
    result[index] = reclassified(
      kinds[index]!,
      identifiers[index]!,
      types[order]!,
      members,
      shapes,
    );
  });
  return result;
}
