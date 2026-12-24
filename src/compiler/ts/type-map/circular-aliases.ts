import type { SourceFile, TypeAliasDeclaration, TypeNode, TypeReferenceNode } from 'typescript/ast';
import {
  isIdentifier,
  isIntersectionTypeNode,
  isParenthesizedTypeNode,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { refuseTypeName } from '../type-map.js';
import { isCollidingName } from './refused-types.js';
import { fileRunTable } from '../source-file/run-state.js';
import { circularAliasSentence } from './circular-alias-sentence.js';
import { isOnlyAtOptions } from '../options-object/only-at-options.js';

export interface AliasCircle {
  readonly names: ReadonlySet<string>;
  readonly chain: readonly string[];
  readonly closing: TypeReferenceNode;
}

type Needs = ReadonlyMap<string, TypeReferenceNode>;
type Aliases = ReadonlyMap<string, Needs>;

function aliasDeclarationsOf(sourceFile: SourceFile): ReadonlyMap<string, TypeAliasDeclaration> {
  const out = new Map<string, TypeAliasDeclaration>();
  for (const stmt of sourceFile.statements)
    if (isTypeAliasDeclaration(stmt) && !out.has(stmt.name.text)) out.set(stmt.name.text, stmt);
  return out;
}

function aliasNeedsFirst(
  declaration: TypeAliasDeclaration,
  aliases: ReadonlyMap<string, TypeAliasDeclaration>,
): Needs {
  const parameters = new Set((declaration.typeParameters ?? []).map((p) => p.name.text));
  const out = new Map<string, TypeReferenceNode>();
  const pending: TypeNode[] = [declaration.type];
  for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
    if (isParenthesizedTypeNode(at)) pending.push(at.type);
    else if (isUnionTypeNode(at) || isIntersectionTypeNode(at))
      pending.push(...[...at.types].reverse());
    else if (isTypeReferenceNode(at) && isIdentifier(at.typeName)) {
      const name = at.typeName.text;
      const named = parameters.has(name) ? undefined : aliases.get(name);
      if (named === undefined) continue;
      if (!out.has(name)) out.set(name, at);
      if (named.typeParameters !== undefined)
        pending.push(...[...(at.typeArguments ?? [])].reverse());
    }
  }
  return out;
}

function neededByOf(aliases: Aliases): ReadonlyMap<string, readonly string[]> {
  const out = new Map([...aliases.keys()].map((name) => [name, [] as string[]]));
  for (const [by, needs] of aliases) for (const name of needs.keys()) out.get(name)!.push(by);
  return out;
}

function leadToNoCircle(
  aliases: Aliases,
  neededBy: ReadonlyMap<string, readonly string[]>,
): ReadonlySet<string> {
  const left = new Map([...aliases].map(([name, needs]) => [name, needs.size]));
  const out = new Set([...left].flatMap(([name, count]) => (count === 0 ? [name] : [])));
  for (const name of out)
    for (const by of neededBy.get(name)!) {
      left.set(by, left.get(by)! - 1);
      if (left.get(by) === 0) out.add(by);
    }
  return out;
}

function circleThrough(
  start: string,
  aliases: Aliases,
  neededBy: ReadonlyMap<string, readonly string[]>,
): AliasCircle | undefined {
  const cameFrom = new Map<string, string>();
  let closing: { readonly from: string; readonly at: TypeReferenceNode } | undefined;
  const reached = new Set([start]);
  for (const from of reached)
    for (const [name, at] of aliases.get(from)!) {
      if (name === start) closing ??= { from, at };
      if (!reached.has(name)) cameFrom.set(name, from);
      reached.add(name);
    }
  if (closing === undefined) return undefined;

  const chain = [start];
  for (let at = closing.from; at !== start; at = cameFrom.get(at)!) chain.unshift(at);
  const names = new Set([start]);
  for (const name of names)
    for (const by of neededBy.get(name)!) if (reached.has(by)) names.add(by);
  return { names, chain: [start, ...chain], closing: closing.at };
}

const CIRCLES = fileRunTable<readonly AliasCircle[]>();

export function aliasCirclesOf(sourceFile: SourceFile): readonly AliasCircle[] {
  const known = CIRCLES.get(sourceFile);
  if (known !== undefined) return known;
  const declarations = aliasDeclarationsOf(sourceFile);
  const aliases = new Map(
    [...declarations].map(([name, declaration]) => [
      name,
      aliasNeedsFirst(declaration, declarations),
    ]),
  );
  const neededBy = neededByOf(aliases);
  const straight = leadToNoCircle(aliases, neededBy);
  const out: AliasCircle[] = [];
  for (const name of aliases.keys()) {
    if (straight.has(name) || out.some(({ names }) => names.has(name))) continue;
    const circle = circleThrough(name, aliases, neededBy);
    if (circle !== undefined) out.push(circle);
  }
  CIRCLES.set(sourceFile, out);
  return out;
}

const refusedAtDeclaration = (sourceFile: SourceFile): readonly AliasCircle[] =>
  aliasCirclesOf(sourceFile).filter(
    ({ names }) =>
      ![...names].some((name) => isCollidingName(sourceFile, name)) &&
      [...names].some((name) => !isOnlyAtOptions(sourceFile, name)),
  );

export function refuseCircularAliases(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const { names, chain, closing } of refusedAtDeclaration(sourceFile)) {
    names.forEach((name) => refuseTypeName(sourceFile, name));
    diagnostics.push(
      makeDiagnostic(sourceFile, closing, circularAliasSentence(chain), TS_CODES.UNKNOWN_TYPE),
    );
  }
}
