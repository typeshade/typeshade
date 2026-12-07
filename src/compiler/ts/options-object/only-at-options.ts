import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';

interface Scan {
  readonly byHome: Map<string | undefined, Set<string>>;
  readonly inOptions: Set<string>;
}

function namesBelow(node: ts.Node, into: Set<string>): void {
  if (ts.isIdentifier(node)) into.add(node.text);
  ts.forEachChild(node, (child) => namesBelow(child, into));
}

function scanNode(node: ts.Node, into: Set<string>, scan: Scan): void {
  if (ts.isIdentifier(node)) {
    into.add(node.text);
    return;
  }
  const options = isAttributeType(node as ts.TypeNode)
    ? attributeArgumentsOf(node as ts.TypeReferenceNode).options
    : undefined;
  ts.forEachChild(node, (child) => {
    if (child === options) namesBelow(child, scan.inOptions);
    else scanNode(child, into, scan);
  });
}

function scanOf(sourceFile: ts.SourceFile): Scan {
  const scan: Scan = { byHome: new Map(), inOptions: new Set() };
  for (const stmt of sourceFile.statements) {
    const declared = ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt);
    const home = declared ? stmt.name.text : undefined;
    const into = scan.byHome.get(home) ?? new Set<string>();
    scan.byHome.set(home, into);
    ts.forEachChild(stmt, (child) => {
      if (child !== (stmt as { name?: ts.Node }).name) scanNode(child, into, scan);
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

const cache = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

function onlyAtOptions(sourceFile: ts.SourceFile): ReadonlySet<string> {
  const known = cache.get(sourceFile);
  if (known !== undefined) return known;
  const out = new Set<string>();
  const declarations = sourceFile.statements.filter(
    (stmt): stmt is ts.ClassDeclaration | ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
      ts.isClassDeclaration(stmt) ||
      ts.isInterfaceDeclaration(stmt) ||
      ts.isTypeAliasDeclaration(stmt),
  );
  if (declarations.length > 0) {
    const scan = scanOf(sourceFile);
    const used = closure(scan.byHome.get(undefined) ?? new Set(), scan.byHome);
    const atOptions = closure(scan.inOptions, scan.byHome);
    for (const declaration of declarations) {
      const name = declaration.name?.text;
      if (name !== undefined && atOptions.has(name) && !used.has(name)) out.add(name);
    }
  }
  cache.set(sourceFile, out);
  return out;
}

export function isOnlyAtOptions(sourceFile: ts.SourceFile, name: string): boolean {
  return onlyAtOptions(sourceFile).has(name);
}
