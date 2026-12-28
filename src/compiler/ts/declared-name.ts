// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import { SyntaxKind, canHaveModifiers } from 'typescript/ast';
import type {
  BindingName,
  ClassDeclaration,
  EnumDeclaration,
  FunctionDeclaration,
  ModuleBlock,
  ModuleDeclaration,
  Node,
  SourceFile,
  Statement,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBindingElement,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
type Block = SourceFile | ModuleBlock | ModuleDeclaration;

interface Declared {
  readonly decl: Node;
  readonly exported: boolean;
}

const hasExport = (st: Statement): boolean =>
  canHaveModifiers(st) &&
  (st.getModifiers()?.some((m) => m.kind === SyntaxKind.ExportKeyword) ?? false);

const statementsOf = (block: Block): readonly Statement[] =>
  isModuleDeclaration(block) ? [block] : block.statements;

function blockOf(ns: ModuleDeclaration): Block | undefined {
  const { body } = ns;
  if (body === undefined) return undefined;
  if (isModuleBlock(body)) return body;
  return isModuleDeclaration(body) ? body : undefined;
}

export function holdsValues(ns: ModuleDeclaration): boolean {
  const block = blockOf(ns);
  if (block === undefined) return false;
  return statementsOf(block).some((st) =>
    isModuleDeclaration(st)
      ? holdsValues(st)
      : !isInterfaceDeclaration(st) && !isTypeAliasDeclaration(st),
  );
}

function eachBoundName(
  name: BindingName,
  holder: Node,
  see: (name: string, decl: Node) => void,
): void {
  if (isIdentifier(name)) {
    see(name.text, holder);
    return;
  }
  for (const el of name.elements) {
    if (el.name !== undefined) eachBoundName(el.name, el, see);
  }
}

const VALUES = new WeakMap<Block, ReadonlyMap<string, Declared>>();

function valuesOf(block: Block): ReadonlyMap<string, Declared> {
  const had = VALUES.get(block);
  if (had !== undefined) return had;
  const out = new Map<string, Declared>();
  for (const st of statementsOf(block)) {
    const exported = isModuleDeclaration(block) || hasExport(st);
    const see = (name: string, decl: Node): void => {
      const had = out.get(name)?.decl;
      const isOverload = had !== undefined && isFunctionDeclaration(had) && had.body === undefined;
      if (had === undefined || (isOverload && isFunctionDeclaration(decl))) {
        out.set(name, { decl, exported });
      }
    };
    if (isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) eachBoundName(d.name, d, see);
    } else if (
      (isFunctionDeclaration(st) ||
        isClassDeclaration(st) ||
        isEnumDeclaration(st) ||
        (isModuleDeclaration(st) && holdsValues(st))) &&
      st.name !== undefined &&
      isIdentifier(st.name)
    ) {
      see(st.name.text, st);
    }
  }
  if (isSourceFile(block)) {
    for (const st of block.statements) {
      if (!isModuleDeclaration(st) || out.has(st.name.text)) continue;
      out.set(st.name.text, { decl: st, exported: hasExport(st) });
    }
  }
  VALUES.set(block, out);
  return out;
}

const MERGED = new WeakMap<ModuleDeclaration, readonly ModuleDeclaration[]>();

function homesOf(ns: ModuleDeclaration): { readonly home: Block; readonly blocks: Block[] } {
  const around: Node = ns.parent;
  const dotted = isModuleDeclaration(around);
  const home: Block = dotted ? ns : (around as SourceFile | ModuleBlock);
  const outer = dotted
    ? around
    : isModuleBlock(around)
      ? (around.parent as ModuleDeclaration)
      : undefined;
  const blocks =
    outer !== undefined && (dotted || hasExport(ns))
      ? mergedNamespaces(outer).flatMap((o) => blockOf(o) ?? [])
      : [home];
  return { home, blocks };
}

export function functionBeside(ns: ModuleDeclaration): FunctionDeclaration | undefined {
  const { home, blocks } = homesOf(ns);
  return blocks
    .flatMap((block) => statementsOf(block).filter((st) => block === home || hasExport(st)))
    .find((st): st is FunctionDeclaration => {
      return isFunctionDeclaration(st) && st.name?.text === ns.name.text;
    });
}

export function mergedNamespaces(ns: ModuleDeclaration): readonly ModuleDeclaration[] {
  const had = MERGED.get(ns);
  if (had !== undefined) return had;
  const { home, blocks } = homesOf(ns);
  const out = blocks.flatMap((block) =>
    statementsOf(block).filter(
      (st): st is ModuleDeclaration =>
        isModuleDeclaration(st) &&
        st.name.text === ns.name.text &&
        (block === home || isModuleDeclaration(block) || hasExport(st)),
    ),
  );
  MERGED.set(ns, out);
  return out;
}

export function namespaceBeside(
  decl: ClassDeclaration | FunctionDeclaration | EnumDeclaration,
): ModuleDeclaration | undefined {
  const home = decl.parent;
  if (!isSourceFile(home) && !isModuleBlock(home)) return undefined;
  const around = home.parent;
  const others =
    around !== undefined && isModuleDeclaration(around) && hasExport(decl)
      ? mergedNamespaces(around).flatMap((o) => blockOf(o) ?? [])
      : [];
  for (const block of [home, ...others]) {
    const found = statementsOf(block).find(
      (st): st is ModuleDeclaration =>
        isModuleDeclaration(st) &&
        st.name.text === decl.name?.text &&
        (block === home || isModuleDeclaration(block) || hasExport(st)),
    );
    if (found !== undefined) return found;
  }
  return undefined;
}

function exportedValue(ns: ModuleDeclaration, name: string): Node | undefined {
  for (const one of mergedNamespaces(ns)) {
    const block = blockOf(one);
    const hit = block === undefined ? undefined : valuesOf(block).get(name);
    if (hit?.exported === true) return hit.decl;
  }
  return undefined;
}

export const exportedNames = (ns: ModuleDeclaration): readonly string[] =>
  mergedNamespaces(ns)
    .flatMap((one) => blockOf(one) ?? [])
    .flatMap((block) => [...valuesOf(block)].flatMap(([name, d]) => (d.exported ? [name] : [])));

export function valueDeclaredIn(at: Node, name: string): Node | undefined {
  if (isModuleDeclaration(at)) return exportedValue(at, name);
  return isModuleBlock(at) || isSourceFile(at) ? valuesOf(at).get(name)?.decl : undefined;
}

export function emittedNameOf(decl: Node, name: string): string {
  const parts = [name];
  for (let at: Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (isModuleDeclaration(at)) parts.unshift(at.name.text);
  }
  return parts.join('_');
}

function declarationAt(site: Node, name: string): Node | undefined {
  for (let at: Node | undefined = site; at !== undefined; at = at.parent) {
    const found = valueDeclaredIn(at, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function declaredNameAt(site: Node, name: string): string | undefined {
  const found = declarationAt(site, name);
  return found === undefined ? undefined : emittedNameOf(found, name);
}

function holdsAValue(decl: Node): boolean {
  if (!isVariableDeclaration(decl)) return isBindingElement(decl);
  const { initializer } = decl;
  return (
    initializer === undefined ||
    !(isArrowFunction(initializer) || isFunctionExpression(initializer))
  );
}

export function declaredVariableAt(site: Node, name: string): string | undefined {
  const found = declarationAt(site, name);
  return found !== undefined && holdsAValue(found) ? emittedNameOf(found, name) : undefined;
}
