import type {
  ClassDeclaration,
  InterfaceDeclaration,
  Node,
  SourceFile,
  TypeAliasDeclaration,
  TypeNode,
  TypeReferenceNode,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';
import { fileRunTable } from '../source-file/run-state.js';

interface Scan {
  readonly byHome: Map<string | undefined, Set<string>>;
  readonly inOptions: Set<string>;
}

function namesBelow(node: Node, into: Set<string>): void {
  if (isIdentifier(node)) into.add(node.text);
  node.forEachChild((child) => namesBelow(child, into));
}

function scanNode(node: Node, into: Set<string>, scan: Scan): void {
  if (isIdentifier(node)) {
    into.add(node.text);
    return;
  }
  const options = isAttributeType(node as TypeNode)
    ? attributeArgumentsOf(node as TypeReferenceNode).options
    : undefined;
  node.forEachChild((child) => {
    if (child === options) namesBelow(child, scan.inOptions);
    else scanNode(child, into, scan);
  });
}

function scanOf(sourceFile: SourceFile): Scan {
  const scan: Scan = { byHome: new Map(), inOptions: new Set() };
  for (const stmt of sourceFile.statements) {
    const declared =
      isTypeAliasDeclaration(stmt) ||
      isInterfaceDeclaration(stmt) ||
      (isClassDeclaration(stmt) && stmt.name !== undefined);
    const home = declared ? stmt.name!.text : undefined;
    const into = scan.byHome.get(home) ?? new Set<string>();
    scan.byHome.set(home, into);
    stmt.forEachChild((child) => {
      if (child !== (stmt as { name?: Node }).name) scanNode(child, into, scan);
    });
  }
  return scan;
}

function closure(seeds: ReadonlySet<string>, byHome: ReadonlyMap<string | undefined, Set<string>>) {
  const reached = new Set(seeds);
  const pending = [...seeds];
  while (pending.length > 0) {
    for (const name of byHome.get(pending.pop()!) ?? []) {
      if (reached.has(name)) continue;
      reached.add(name);
      pending.push(name);
    }
  }
  return reached;
}

const cache = fileRunTable<ReadonlySet<string>>();

function onlyAtOptions(sourceFile: SourceFile): ReadonlySet<string> {
  const known = cache.get(sourceFile);
  if (known !== undefined) return known;
  const out = new Set<string>();
  const declarations = sourceFile.statements.filter(
    (stmt): stmt is ClassDeclaration | InterfaceDeclaration | TypeAliasDeclaration =>
      isClassDeclaration(stmt) || isInterfaceDeclaration(stmt) || isTypeAliasDeclaration(stmt),
  );
  if (declarations.length > 0) {
    const scan = scanOf(sourceFile);
    const atOptions = closure(scan.inOptions, scan.byHome);
    const classes = declarations.filter(isClassDeclaration);
    let candidates = new Set(
      declarations.flatMap((d) =>
        d.name !== undefined && atOptions.has(d.name.text) ? [d.name.text] : [],
      ),
    );
    for (;;) {
      const seeds = new Set(scan.byHome.get(undefined) ?? []);
      for (const declaration of classes) {
        const name = declaration.name?.text;
        if (name !== undefined && !candidates.has(name))
          for (const used of scan.byHome.get(name) ?? []) seeds.add(used);
      }
      const used = closure(seeds, scan.byHome);
      const next = new Set([...candidates].filter((name) => !used.has(name)));
      if (next.size === candidates.size) {
        candidates = next;
        break;
      }
      candidates = next;
    }
    for (const name of candidates) out.add(name);
  }
  cache.set(sourceFile, out);
  return out;
}

export function isOnlyAtOptions(sourceFile: SourceFile, name: string): boolean {
  return onlyAtOptions(sourceFile).has(name);
}
