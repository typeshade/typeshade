// The plan of `scripts/remove-reexports.ts` (series S13 of docs/structure-refactoring-plan.md):
// every named `export { … } from` of an ordinary module in one directory goes, and every file that
// imported a name through it imports the name from the module that the re-export named.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import type {
  ExportSpecifier,
  ImportClause,
  ImportDeclaration,
  ImportSpecifier,
  NamedExports,
  NamedImports,
  Node,
  SourceFile,
  Statement,
  StringLiteral,
} from 'typescript/ast';
import {
  isCallExpression,
  isExportDeclaration,
  isImportDeclaration,
  isNamedExports,
  isNamedImports,
  isNoSubstitutionTemplateLiteral,
  isStringLiteral,
  isTemplateExpression,
  isTypeOnlyImportDeclaration,
} from 'typescript/ast/is';
import { ModuleKind } from 'typescript/sync';
import type { CompilerOptions, ModuleResolver } from 'typescript/sync';
import { withResolver } from '../../src/compiler/ts/program/open-project.js';
import { parseSourceFile } from '../../src/compiler/ts/program/source-file.js';

export interface Skip {
  readonly file: string;
  readonly reason: string;
}

export interface Removal {
  readonly file: string;
  readonly name: string;
  readonly importers: readonly string[];
}

export interface ReexportPlan {
  readonly writes: ReadonlyMap<string, string>;
  readonly removed: readonly Removal[];
  readonly skipped: readonly Skip[];
  readonly emptied: readonly string[];
}

export interface PlanInput {
  readonly root: string;
  readonly files: readonly string[];
  readonly dir: string;
  readonly entries: ReadonlySet<string>;
  readonly options: CompilerOptions;
  readonly facades?: boolean;
  /** Modules to leave as they are, each with the reason the caller gives. */
  readonly keep?: ReadonlyMap<string, string>;
}

interface Reexport {
  readonly target: string;
  readonly name: string;
  readonly typeOnly: boolean;
}

interface Move {
  readonly target: string;
  readonly element: string;
  readonly typeOnly: boolean;
  readonly local: string;
}

interface DeclEdit {
  readonly removed: Set<ImportSpecifier | ExportSpecifier>;
  readonly merged: string[];
  readonly after: Move[];
}

const posixPath = (p: string): string => p.split('\\').join('/');

const LOADERS = /^(import|require|vi\.(mock|doMock|importActual|importMock))$/;

const GENERATED = /\bfrom\s+['"`]|\bimport\(/;

const clauseIsTypeOnly = (clause: ImportClause | undefined): boolean =>
  clause !== undefined && isTypeOnlyImportDeclaration(clause);

export function planReexportRemoval(input: PlanInput): ReexportPlan {
  return withResolver(input.options, (resolver) => planWith(input, resolver));
}

function planWith(input: PlanInput, resolver: ModuleResolver): ReexportPlan {
  const { root, files } = input;
  const dir = posixPath(input.dir).replace(/\/$/, '');
  const sources = new Map<string, SourceFile>();
  for (const f of files) {
    const full = join(root, f);
    if (existsSync(full)) sources.set(f, parseSourceFile(f, readFileSync(full, 'utf8')));
  }
  const resolve = (spec: string, from: string): string | undefined => {
    const r = resolver.resolveModuleName(
      spec,
      dirname(join(root, from)),
      ModuleKind.ESNext,
    ).resolvedModule;
    if (r === undefined || r.isExternalLibraryImport === true) return undefined;
    const rel = posixPath(relative(root, r.resolvedFileName));
    return sources.has(rel) ? rel : undefined;
  };
  const starTargets = new Set<string>();
  const named = new Map<string, Set<string>>();
  const specifierNodes = new Set<Node>();
  for (const [f, sf] of sources) {
    for (const st of sf.statements) {
      if (!(isImportDeclaration(st) || isExportDeclaration(st))) continue;
      if (st.moduleSpecifier === undefined || !isStringLiteral(st.moduleSpecifier)) continue;
      specifierNodes.add(st.moduleSpecifier);
      if (isExportDeclaration(st) && st.exportClause === undefined) {
        const t = resolve(st.moduleSpecifier.text, f);
        if (t !== undefined) starTargets.add(t);
      }
    }
    const note = (key: string | undefined): void => {
      if (key !== undefined) named.set(key, (named.get(key) ?? new Set()).add(f));
    };
    const visit = (n: Node): void => {
      if (isCallExpression(n) && LOADERS.test(n.expression.getText(sf))) {
        const arg = n.arguments[0];
        if (arg !== undefined && (isStringLiteral(arg) || isNoSubstitutionTemplateLiteral(arg))) {
          note(arg.text.startsWith('.') ? resolve(arg.text, f) : undefined);
          note(arg.text);
        }
      } else if (
        (isStringLiteral(n) || isNoSubstitutionTemplateLiteral(n) || isTemplateExpression(n)) &&
        !specifierNodes.has(n) &&
        GENERATED.test(n.getText(sf))
      )
        note(n.getText(sf));
      n.forEachChild(visit);
    };
    visit(sf);
  }
  const namedInString = (shim: string): string | undefined => {
    const bare = shim.replace(/\.ts$/, '');
    for (const [key, where] of named)
      if (key === shim || key.includes(bare)) for (const w of where) if (w !== shim) return w;
    return undefined;
  };

  const skipped: Skip[] = [];
  const shims = new Map<string, Map<string, Reexport>>();
  for (const [f, sf] of sources) {
    if (!f.startsWith(`${dir}/`) && f !== `${dir}.ts`) continue;
    if (/\.(test|spec)\.ts$/.test(f) || f.endsWith('.shade.ts')) continue;
    const reexports = new Map<string, Reexport>();
    for (const st of sf.statements) {
      if (!isExportDeclaration(st) || st.moduleSpecifier === undefined) continue;
      if (st.exportClause === undefined || !isNamedExports(st.exportClause)) continue;
      const target = resolve((st.moduleSpecifier as StringLiteral).text, f);
      if (target === undefined) continue;
      for (const e of st.exportClause.elements)
        reexports.set(e.name.text, {
          target,
          name: (e.propertyName ?? e.name).text,
          typeOnly: st.isTypeOnly || e.isTypeOnly,
        });
    }
    if (reexports.size === 0) continue;
    const kept = input.keep?.get(f);
    if (kept !== undefined) skipped.push({ file: f, reason: kept });
    else if (input.entries.has(f))
      skipped.push({ file: f, reason: 'a package entry: its re-exports are the public surface' });
    else if (posix.basename(f) === 'index.ts')
      skipped.push({ file: f, reason: 'an index.ts (proposal P-c is open)' });
    else if (starTargets.has(f))
      skipped.push({ file: f, reason: 'another module re-exports it with export *' });
    else if (
      input.facades !== true &&
      sf.statements.every((st) => isExportDeclaration(st) || isImportDeclaration(st))
    )
      skipped.push({
        file: f,
        reason: 'a facade: removing it is its own change, with its anchors and prose',
      });
    else {
      const w = namedInString(f);
      if (w !== undefined) skipped.push({ file: f, reason: `${w} names its path in a string` });
      else shims.set(f, reexports);
    }
  }
  // A re-export may name a module whose own re-export goes too: follow the chain to the module
  // that keeps the name, or an importer would be pointed at a re-export this plan removes.
  for (const reexports of shims.values())
    for (const [name, first] of reexports) {
      let r = first;
      const seen = new Set<string>();
      for (let next = shims.get(r.target)?.get(r.name); next !== undefined;) {
        if (seen.has(r.target)) throw new Error(`${r.target} re-exports ${r.name} in a cycle`);
        seen.add(r.target);
        r = { ...next, typeOnly: r.typeOnly || next.typeOnly };
        next = shims.get(r.target)?.get(r.name);
      }
      reexports.set(name, r);
    }

  const edits = new Map<string, Map<Statement, DeclEdit>>();
  const editOf = (f: string, st: Statement): DeclEdit => {
    const m = edits.get(f) ?? new Map<Statement, DeclEdit>();
    edits.set(f, m);
    const e = m.get(st) ?? { removed: new Set(), merged: [], after: [] };
    m.set(st, e);
    return e;
  };
  const users = new Map<string, Set<string>>();
  for (const [f, sf] of sources) {
    for (const st of sf.statements) {
      if (!(isImportDeclaration(st) || isExportDeclaration(st))) continue;
      if (st.moduleSpecifier === undefined || !isStringLiteral(st.moduleSpecifier)) continue;
      if (isExportDeclaration(st) && shims.has(f)) continue;
      const shim = resolve(st.moduleSpecifier.text, f);
      const reexports = shim === undefined ? undefined : shims.get(shim);
      if (shim === undefined || reexports === undefined) continue;
      const clause = isImportDeclaration(st) ? st.importClause : undefined;
      const bindings = isImportDeclaration(st) ? clause?.namedBindings : st.exportClause;
      if (bindings !== undefined && !isNamedImports(bindings) && !isNamedExports(bindings)) {
        shims.delete(shim);
        skipped.push({ file: shim, reason: `${f} imports it as a namespace` });
        continue;
      }
      const declType = isImportDeclaration(st) ? clauseIsTypeOnly(clause) : st.isTypeOnly;
      for (const el of bindings?.elements ?? []) {
        const r = reexports.get((el.propertyName ?? el.name).text);
        if (r === undefined) continue;
        const local = el.name.text;
        const typeOnly = declType || el.isTypeOnly || r.typeOnly;
        const e = editOf(f, st);
        e.removed.add(el);
        e.after.push({
          target: r.target,
          local,
          typeOnly,
          element: r.name === local ? r.name : `${r.name} as ${local}`,
        });
        users.set(
          `${shim}#${(el.propertyName ?? el.name).text}`,
          (users.get(`${shim}#${(el.propertyName ?? el.name).text}`) ?? new Set()).add(f),
        );
      }
    }
  }
  for (const [f, perDecl] of edits) {
    const sf = sources.get(f)!;
    for (const [st, e] of perDecl) {
      if (!isImportDeclaration(st)) continue;
      const keep: Move[] = [];
      for (const mv of e.after) {
        const host2 = sf.statements.find(
          (s): s is ImportDeclaration =>
            isImportDeclaration(s) &&
            s !== st &&
            isStringLiteral(s.moduleSpecifier) &&
            resolve(s.moduleSpecifier.text, f) === mv.target &&
            s.importClause?.namedBindings !== undefined &&
            isNamedImports(s.importClause.namedBindings) &&
            (!clauseIsTypeOnly(s.importClause) || mv.typeOnly),
        );
        if (host2 === undefined) {
          keep.push(mv);
          continue;
        }
        const existing = (host2.importClause!.namedBindings as NamedImports).elements;
        if (existing.some((x) => x.name.text === mv.local)) continue;
        const prefix = mv.typeOnly && !clauseIsTypeOnly(host2.importClause) ? 'type ' : '';
        editOf(f, host2).merged.push(prefix + mv.element);
      }
      e.after.length = 0;
      e.after.push(...keep);
    }
  }

  const writes = new Map<string, string>();
  const specOf = (from: string, target: string): string => {
    const r = posix.relative(posix.dirname(from), target).replace(/\.ts$/, '.js');
    return r.startsWith('.') ? r : `./${r}`;
  };
  const render = (f: string, st: Statement, e: DeclEdit): string => {
    const out: string[] = [];
    if (isImportDeclaration(st)) {
      const clause = st.importClause;
      const named = clause?.namedBindings as NamedImports | undefined;
      const rest = [
        ...(named?.elements.filter((x) => !e.removed.has(x)).map((x) => x.getText()) ?? []),
        ...e.merged,
      ];
      const head = clause?.name?.getText();
      if (clause === undefined) out.push(st.getText());
      else if (head !== undefined || rest.length > 0) {
        const parts = [head, rest.length > 0 ? `{ ${rest.join(', ')} }` : undefined].filter(
          Boolean,
        );
        out.push(
          `import ${clauseIsTypeOnly(clause) ? 'type ' : ''}${parts.join(', ')} from ${st.moduleSpecifier.getText()};`,
        );
      }
    } else if (isExportDeclaration(st)) {
      const named = st.exportClause as NamedExports;
      const rest = named.elements.filter((x) => !e.removed.has(x)).map((x) => x.getText());
      if (rest.length > 0)
        out.push(
          `export ${st.isTypeOnly ? 'type ' : ''}{ ${rest.join(', ')} } from ${st.moduleSpecifier!.getText()};`,
        );
    }
    const groups = new Map<string, Move[]>();
    for (const mv of e.after) groups.set(mv.target, [...(groups.get(mv.target) ?? []), mv]);
    for (const g of groups.values()) {
      const kind = isImportDeclaration(st) ? 'import' : 'export';
      const allTypes = g.every((m) => m.typeOnly);
      const names = g.map((m) => (m.typeOnly && !allTypes ? `type ${m.element}` : m.element));
      out.push(
        `${kind} ${allTypes ? 'type ' : ''}{ ${names.join(', ')} } from '${specOf(f, g[0]!.target)}';`,
      );
    }
    return out.join('\n');
  };
  const removed: Removal[] = [];
  for (const [shim, reexports] of shims) {
    for (const [name] of reexports)
      removed.push({ file: shim, name, importers: [...(users.get(`${shim}#${name}`) ?? [])] });
    const sf = sources.get(shim)!;
    for (const st of sf.statements) {
      if (!isExportDeclaration(st) || st.moduleSpecifier === undefined) continue;
      if (st.exportClause === undefined || !isNamedExports(st.exportClause)) continue;
      const e = editOf(shim, st);
      for (const el of st.exportClause.elements) if (reexports.has(el.name.text)) e.removed.add(el);
    }
  }
  for (const [f, perDecl] of edits) {
    const sf = sources.get(f)!;
    let text = sf.text;
    const ordered = [...perDecl].sort(([a], [b]) => b.getStart() - a.getStart());
    for (const [st, e] of ordered) {
      const next = render(f, st, e);
      let end = st.getEnd();
      if (next === '' && text[end] === '\r') end += 1;
      if (next === '' && text[end] === '\n') end += 1;
      text = text.slice(0, st.getStart()) + next + text.slice(end);
    }
    if (text !== sf.text) writes.set(f, text);
  }
  const emptied = [...writes]
    .filter(([f, text]) => parseSourceFile(f, text).statements.length === 0)
    .map(([f]) => f);
  return { writes, removed, skipped, emptied };
}
