import ts from 'typescript';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { isOnlyAtOptions } from '../options-object/only-at-options.js';

export interface AliasCircle {
  readonly names: ReadonlySet<string>;
  readonly chain: readonly string[];
  readonly closing: ts.TypeReferenceNode;
}

interface Alias {
  readonly name: string;
  readonly leadsTo: ReadonlyMap<string, ts.TypeReferenceNode>;
}

function aliasDeclarationsOf(
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, ts.TypeAliasDeclaration> {
  const out = new Map<string, ts.TypeAliasDeclaration>();
  for (const stmt of sourceFile.statements)
    if (ts.isTypeAliasDeclaration(stmt) && !out.has(stmt.name.text)) out.set(stmt.name.text, stmt);
  return out;
}

function aliasNeedsFirst(
  declaration: ts.TypeAliasDeclaration,
  isAlias: (name: string) => boolean,
): Alias['leadsTo'] {
  const parameters = new Set((declaration.typeParameters ?? []).map((p) => p.name.text));
  const out = new Map<string, ts.TypeReferenceNode>();
  const pending: ts.TypeNode[] = [declaration.type];
  for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
    if (ts.isParenthesizedTypeNode(at)) pending.push(at.type);
    else if (ts.isUnionTypeNode(at) || ts.isIntersectionTypeNode(at))
      pending.push(...[...at.types].reverse());
    else if (ts.isTypeReferenceNode(at) && ts.isIdentifier(at.typeName)) {
      const name = at.typeName.text;
      if (parameters.has(name) || !isAlias(name)) continue;
      if (!out.has(name)) out.set(name, at);
      pending.push(...[...(at.typeArguments ?? [])].reverse());
    }
  }
  return out;
}

function shortestWayBack(
  start: Alias,
  aliases: ReadonlyMap<string, Alias>,
): AliasCircle | undefined {
  const cameFrom = new Map<string, Alias>();
  const reached: Alias[] = [start];
  for (const at of reached)
    for (const [name, reference] of at.leadsTo) {
      if (name === start.name) {
        const chain = [start.name];
        for (let back = at; back !== start; back = cameFrom.get(back.name)!)
          chain.unshift(back.name);
        return { names: new Set(), chain: [start.name, ...chain], closing: reference };
      }
      if (cameFrom.has(name)) continue;
      cameFrom.set(name, at);
      reached.push(aliases.get(name)!);
    }
  return undefined;
}

function reachableFrom(name: string, aliases: ReadonlyMap<string, Alias>): ReadonlySet<string> {
  const reached = new Set<string>(aliases.get(name)!.leadsTo.keys());
  for (const next of reached) for (const to of aliases.get(next)!.leadsTo.keys()) reached.add(to);
  return reached;
}

const CIRCLES = new WeakMap<ts.SourceFile, readonly AliasCircle[]>();

export function aliasCirclesOf(sourceFile: ts.SourceFile): readonly AliasCircle[] {
  const known = CIRCLES.get(sourceFile);
  if (known !== undefined) return known;
  const declarations = aliasDeclarationsOf(sourceFile);
  const aliases = new Map(
    [...declarations].map(([name, declaration]) => [
      name,
      { name, leadsTo: aliasNeedsFirst(declaration, (n) => declarations.has(n)) },
    ]),
  );
  const out: AliasCircle[] = [];
  const told = new Set<string>();
  for (const alias of aliases.values()) {
    if (alias.leadsTo.size === 0 || told.has(alias.name)) continue;
    const circle = shortestWayBack(alias, aliases);
    if (circle === undefined) continue;
    const names = new Set(
      [...reachableFrom(alias.name, aliases)].filter((n) =>
        reachableFrom(n, aliases).has(alias.name),
      ),
    );
    names.forEach((n) => told.add(n));
    out.push({ ...circle, names });
  }
  CIRCLES.set(sourceFile, out);
  return out;
}

const refusedAtDeclaration = (sourceFile: ts.SourceFile): readonly AliasCircle[] =>
  aliasCirclesOf(sourceFile).filter(({ names }) =>
    [...names].some((name) => !isOnlyAtOptions(sourceFile, name)),
  );

export const circularAliasNames = (sourceFile: ts.SourceFile): readonly string[] =>
  refusedAtDeclaration(sourceFile).flatMap(({ names }) => [...names]);

export function refuseCircularAliases(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const { chain, closing } of refusedAtDeclaration(sourceFile))
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        closing,
        `Type alias "${chain[0]!}" is defined in terms of itself (${chain.join(' -> ')}), so it names no type.`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
}
