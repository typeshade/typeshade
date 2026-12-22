// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';

type Block = ts.SourceFile | ts.ModuleBlock | ts.ModuleDeclaration;

interface Declared {
  readonly decl: ts.Node;
  readonly exported: boolean;
}

const hasExport = (st: ts.Statement): boolean =>
  ts.canHaveModifiers(st) &&
  (ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false);

const statementsOf = (block: Block): readonly ts.Statement[] =>
  ts.isModuleDeclaration(block) ? [block] : block.statements;

function blockOf(ns: ts.ModuleDeclaration): Block | undefined {
  const { body } = ns;
  if (body === undefined) return undefined;
  if (ts.isModuleBlock(body)) return body;
  return ts.isModuleDeclaration(body) ? body : undefined;
}

function holdsValues(ns: ts.ModuleDeclaration): boolean {
  const block = blockOf(ns);
  if (block === undefined) return false;
  return statementsOf(block).some((st) =>
    ts.isModuleDeclaration(st)
      ? holdsValues(st)
      : !ts.isInterfaceDeclaration(st) && !ts.isTypeAliasDeclaration(st),
  );
}

function eachBoundName(
  name: ts.BindingName,
  holder: ts.Node,
  see: (name: string, decl: ts.Node) => void,
): void {
  if (ts.isIdentifier(name)) {
    see(name.text, holder);
    return;
  }
  for (const el of name.elements) {
    if (!ts.isOmittedExpression(el)) eachBoundName(el.name, el, see);
  }
}

const VALUES = new WeakMap<Block, ReadonlyMap<string, Declared>>();

function valuesOf(block: Block): ReadonlyMap<string, Declared> {
  const had = VALUES.get(block);
  if (had !== undefined) return had;
  const out = new Map<string, Declared>();
  for (const st of statementsOf(block)) {
    const exported = ts.isModuleDeclaration(block) || hasExport(st);
    const see = (name: string, decl: ts.Node): void => {
      const had = out.get(name)?.decl;
      const isOverload =
        had !== undefined && ts.isFunctionDeclaration(had) && had.body === undefined;
      if (had === undefined || (isOverload && ts.isFunctionDeclaration(decl))) {
        out.set(name, { decl, exported });
      }
    };
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) eachBoundName(d.name, d, see);
    } else if (
      (ts.isFunctionDeclaration(st) ||
        ts.isClassDeclaration(st) ||
        ts.isEnumDeclaration(st) ||
        (ts.isModuleDeclaration(st) && holdsValues(st))) &&
      st.name !== undefined &&
      ts.isIdentifier(st.name)
    ) {
      see(st.name.text, st);
    }
  }
  if (ts.isSourceFile(block)) {
    for (const st of block.statements) {
      if (!ts.isModuleDeclaration(st) || out.has(st.name.text)) continue;
      out.set(st.name.text, { decl: st, exported: hasExport(st) });
    }
  }
  VALUES.set(block, out);
  return out;
}

const MERGED = new WeakMap<ts.ModuleDeclaration, readonly ts.ModuleDeclaration[]>();

export function mergedNamespaces(ns: ts.ModuleDeclaration): readonly ts.ModuleDeclaration[] {
  const had = MERGED.get(ns);
  if (had !== undefined) return had;
  const around: ts.Node = ns.parent;
  const dotted = ts.isModuleDeclaration(around);
  const home: Block = dotted ? ns : (around as ts.SourceFile | ts.ModuleBlock);
  const outer = dotted ? around : ts.isModuleBlock(around) ? around.parent : undefined;
  const blocks =
    outer !== undefined && (dotted || hasExport(ns))
      ? mergedNamespaces(outer).flatMap((o) => blockOf(o) ?? [])
      : [home];
  const out = blocks.flatMap((block) =>
    statementsOf(block).filter(
      (st): st is ts.ModuleDeclaration =>
        ts.isModuleDeclaration(st) &&
        st.name.text === ns.name.text &&
        (block === home || ts.isModuleDeclaration(block) || hasExport(st)),
    ),
  );
  MERGED.set(ns, out);
  return out;
}

export function namespaceBeside(
  decl: ts.ClassDeclaration | ts.FunctionDeclaration | ts.EnumDeclaration,
): ts.ModuleDeclaration | undefined {
  const home = decl.parent;
  if (!ts.isSourceFile(home) && !ts.isModuleBlock(home)) return undefined;
  const others =
    ts.isModuleBlock(home) && hasExport(decl)
      ? mergedNamespaces(home.parent).flatMap((o) => blockOf(o) ?? [])
      : [];
  for (const block of [home, ...others]) {
    const found = statementsOf(block).find(
      (st): st is ts.ModuleDeclaration =>
        ts.isModuleDeclaration(st) &&
        st.name.text === decl.name?.text &&
        (block === home || ts.isModuleDeclaration(block) || hasExport(st)),
    );
    if (found !== undefined) return found;
  }
  return undefined;
}

function exportedValue(ns: ts.ModuleDeclaration, name: string): ts.Node | undefined {
  for (const one of mergedNamespaces(ns)) {
    const block = blockOf(one);
    const hit = block === undefined ? undefined : valuesOf(block).get(name);
    if (hit?.exported === true) return hit.decl;
  }
  return undefined;
}

export function valueDeclaredIn(at: ts.Node, name: string): ts.Node | undefined {
  if (ts.isModuleDeclaration(at)) return exportedValue(at, name);
  return ts.isModuleBlock(at) || ts.isSourceFile(at) ? valuesOf(at).get(name)?.decl : undefined;
}

export function emittedNameOf(decl: ts.Node, name: string): string {
  const parts = [name];
  for (let at: ts.Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (ts.isModuleDeclaration(at)) parts.unshift(at.name.text);
  }
  return parts.join('_');
}

export function declaredNameAt(site: ts.Node, name: string): string | undefined {
  for (let at: ts.Node | undefined = site; at !== undefined; at = at.parent) {
    const found = valueDeclaredIn(at, name);
    if (found !== undefined) return emittedNameOf(found, name);
  }
  return undefined;
}
