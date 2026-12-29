import { SyntaxKind } from 'typescript/ast';
import {
  canHaveModifiers,
  isBindingElement,
  isExportDeclaration,
  isFunctionExpression,
  isIdentifier,
  isNamedExports,
  isObjectBindingPattern,
  isShorthandPropertyAssignment,
  isVariableStatement,
} from 'typescript/ast/is';
import type { Identifier, QualifiedName, Statement } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import { variableOfOwnName } from '../syntax/own-name.js';
import { symbolRead } from './array-sizes.js';
import { carries } from './carried-statements.js';
import type { CarryInputs } from './carried-statements.js';
import { LIBRARY_SCOPE, namesLibraryScope, type IsInserted } from '../type-map/library-scope.js';
import type { FreshNames } from './apart/fresh-names.js';
import type { NameBook } from './emitted-names.js';
import type { ExportPlan } from './export-plan.js';
import { identifiersIn } from './identifiers.js';
import type { LinkSymbols } from './link-symbols.js';
import { moduleLiteral } from './patterns-over.js';
import { declaresLocalName, topStatementOf } from './statements.js';
import type { Edit, ProgramFile } from './types.js';
import type { Units } from './units.js';
import type { UseTable } from './uses.js';

export interface EditInputs extends CarryInputs {
  readonly symbols: LinkSymbols;
  readonly units: Units;
  readonly book: NameBook;
  readonly plan: ExportPlan;
  readonly uses: UseTable;
  readonly hiding: ReadonlySet<Identifier>;
  readonly isInserted: IsInserted;
  readonly plainEdits: ReadonlyMap<ProgramFile, readonly Edit[]>;
}

function isShorthandBinding(id: Identifier): boolean {
  const { parent } = id;
  return (
    isBindingElement(parent) &&
    parent.name === id &&
    parent.propertyName === undefined &&
    isObjectBindingPattern(parent.parent)
  );
}

function shorthandBindingText(
  { symbols, units, book }: EditInputs,
  localNames: ReadonlyMap<Symbol, string>,
  id: Identifier,
): string {
  const bound = symbols.symbolAt(id);
  const top = bound && units.topNameOf(bound);
  const name = top ? book.emittedName(top.unit, top.name) : bound && localNames.get(bound);
  const mayRename = [...localNames.keys()].some((member) => member.name === id.text);
  const member = mayRename ? symbols.memberTaken(id) : undefined;
  const key = (member && localNames.get(member)) ?? id.text;
  return key === (name ?? id.text) ? key : `${key}: ${name ?? id.text}`;
}

function respelledUses({ uses, book }: EditInputs, f: ProgramFile): ReadonlySet<string> {
  const respelled = new Set<string>();
  for (const use of uses.usesOf.get(f) ?? []) {
    const name = book.emittedName(use.unit, use.name);
    if (use.span !== undefined || name !== use.id.text) respelled.add(name);
  }
  return respelled;
}

function variableOfItsName(id: Identifier): Identifier | undefined {
  const { parent } = id;
  if (!isFunctionExpression(parent) || parent.name !== id) return undefined;
  return variableOfOwnName(parent)?.name as Identifier | undefined;
}

function nameOfVariable(
  { symbols, units, book }: EditInputs,
  localNames: ReadonlyMap<Symbol, string>,
  variable: Identifier,
): string | undefined {
  const symbol = symbols.symbolAt(variable);
  if (symbol === undefined) return undefined;
  const top = units.topNameOf(symbol);
  const name = top === undefined ? localNames.get(symbol) : book.emittedName(top.unit, top.name);
  return name === variable.text ? undefined : name;
}

export function localNamesOf(
  inputs: EditInputs,
  files: Iterable<ProgramFile>,
  apart: FreshNames,
): ReadonlyMap<Symbol, string> {
  const { symbols, units, book } = inputs;
  const localNames = new Map<Symbol, string>();
  for (const f of files) {
    const ownNames = new Set(
      units.units.filter((u) => u.file === f).flatMap((u) => u.names.map((n) => n.text)),
    );
    const respelled = respelledUses(inputs, f);
    for (const stmt of f.sf.statements) {
      if (!carries(inputs, f, stmt)) continue;
      for (const id of identifiersIn(stmt)) {
        if (inputs.hiding.has(id)) {
          const hider = symbols.symbolAt(id);
          if (hider === undefined || units.topNameOf(hider) !== undefined || localNames.has(hider))
            continue;
          const own = book.fresh(f, id.text, (candidate) => apart.isFree(id, candidate));
          apart.take(id, own);
          book.reserve(own);
          localNames.set(hider, own);
          continue;
        }
        const variable = variableOfItsName(id);
        if (variable !== undefined) {
          const own = symbols.symbolAt(id);
          const name = nameOfVariable(inputs, localNames, variable);
          if (own !== undefined && name !== undefined) localNames.set(own, name);
          continue;
        }
        if (!declaresLocalName(id, respelled)) continue;
        if (ownNames.has(id.text) && !respelled.has(id.text)) continue;
        if ((book.owner.get(id.text) ?? f) === f) continue;
        const symbol = symbols.symbolAt(id);
        if (symbol === undefined || units.topNameOf(symbol) !== undefined || localNames.has(symbol))
          continue;
        const name = book.fresh(f, id.text);
        book.reserve(name);
        localNames.set(symbol, name);
      }
    }
  }
  return localNames;
}

function localRenames(
  inputs: EditInputs,
  localNames: ReadonlyMap<Symbol, string>,
  f: ProgramFile,
  edits: Edit[],
): void {
  const { symbols } = inputs;
  for (const stmt of f.sf.statements) {
    if (!carries(inputs, f, stmt)) continue;
    for (const id of identifiersIn(stmt)) {
      const parent = id.parent;
      if (isShorthandBinding(id)) {
        const text = shorthandBindingText(inputs, localNames, id);
        if (text !== id.text) edits.push({ start: id.getStart(f.sf), end: id.getEnd(), text });
        continue;
      }
      const symbol = symbolRead(symbols, id);
      const name = symbol === undefined ? undefined : localNames.get(symbol);
      if (name === undefined) continue;
      edits.push({
        start: id.getStart(f.sf),
        end: id.getEnd(),
        text: isShorthandPropertyAssignment(parent) ? `${id.text}: ${name}` : name,
      });
    }
  }
}

function droppedDeclarationEdits(
  dropped: EditInputs['dropped'],
  f: ProgramFile,
  stmt: Statement,
  edits: Edit[],
): void {
  if (!isVariableStatement(stmt)) return;
  const all = stmt.declarationList.declarations;
  const gone = all.map((d) => isIdentifier(d.name) && dropped.has(d.name));
  const lastKept = gone.lastIndexOf(false);
  for (let i = 0; i < lastKept; i++) {
    if (gone[i] === true)
      edits.push({ start: all[i]!.getStart(f.sf), end: all[i + 1]!.getStart(f.sf), text: '' });
  }
  if (lastKept >= 0 && lastKept < all.length - 1)
    edits.push({ start: all[lastKept]!.getEnd(), end: all[all.length - 1]!.getEnd(), text: '' });
}

function declarationEdits(inputs: EditInputs, f: ProgramFile, edits: Edit[]): void {
  const { symbols, units, book, plan, entry } = inputs;
  for (const stmt of f.sf.statements) {
    if (!carries(inputs, f, stmt)) continue;
    droppedDeclarationEdits(inputs.dropped, f, stmt, edits);
    const unit = inputs.unitOfStatement.get(stmt);
    if (unit !== undefined) {
      const dropExport =
        (f !== entry && !plan.keepsExport.has(unit)) || (f === entry && plan.dropsExport.has(unit));
      if (dropExport) {
        const modifiers = canHaveModifiers(stmt) ? (stmt.getModifiers() ?? []) : [];
        for (const m of modifiers) {
          if (m.kind === SyntaxKind.ExportKeyword || m.kind === SyntaxKind.DefaultKeyword) {
            let end = m.getEnd();
            while (end < f.sf.text.length && /[ \t]/.test(f.sf.text[end]!)) end++;
            edits.push({ start: m.getStart(f.sf), end, text: '' });
          }
        }
      }
      for (const id of unit.names) {
        const name = book.emittedName(unit, id.text);
        if (name !== id.text && !isShorthandBinding(id))
          edits.push({ start: id.getStart(f.sf), end: id.getEnd(), text: name });
      }
    }
    if (isExportDeclaration(stmt) && stmt.exportClause && isNamedExports(stmt.exportClause)) {
      for (const e of stmt.exportClause.elements) {
        const local = symbols.exportTargetOf(e);
        const top = local === undefined ? undefined : units.topNameOf(local);
        if (top === undefined) continue;
        const name = book.emittedName(top.unit, top.name);
        const written = e.propertyName ?? e.name;
        if (name === written.text) continue;
        edits.push(
          e.propertyName === undefined
            ? { start: e.getStart(f.sf), end: e.getEnd(), text: `${name} as ${e.name.text}` }
            : { start: written.getStart(f.sf), end: written.getEnd(), text: name },
        );
      }
    }
  }
}

function useEdits(inputs: EditInputs, f: ProgramFile, edits: Edit[]): void {
  const { book, uses } = inputs;
  for (const size of uses.unresolvedSizes) {
    const stmt = size.file === f ? topStatementOf(size.id) : undefined;
    if (stmt === undefined || !carries(inputs, f, stmt)) continue;
    const name = book.fresh(f, size.id.text);
    book.reserve(name);
    edits.push({ start: size.id.getStart(f.sf), end: size.id.getEnd(), text: name });
  }
  for (const id of uses.unread.get(f) ?? []) {
    const text = moduleLiteral(id, [], () => '');
    edits.push({ start: id.getStart(f.sf), end: id.getEnd(), text });
  }
  const all = uses.usesOf.get(f) ?? [];
  for (const use of all) {
    const stmt = topStatementOf(use.id);
    if (stmt === undefined || !carries(inputs, f, stmt) || isExportDeclaration(stmt)) continue;
    if (use.key !== undefined) {
      const parts = all.filter((u) => u.id === use.id);
      const text = moduleLiteral(use.id, parts, (u) => book.emittedName(u.unit, u.name));
      edits.push({ start: use.id.getStart(f.sf), end: use.id.getEnd(), text });
      continue;
    }
    const name = book.emittedName(use.unit, use.name);
    const node = use.span ?? use.id;
    if (use.span === undefined && name === use.id.text) continue;
    const p = use.id.parent;
    const text =
      isShorthandPropertyAssignment(p) && use.span === undefined ? `${use.id.text}: ${name}` : name;
    edits.push({ start: node.getStart(f.sf), end: node.getEnd(), text });
  }
}

function libraryScopeEdits({ isInserted }: EditInputs, f: ProgramFile, edits: Edit[]): void {
  if (!f.sf.text.includes(LIBRARY_SCOPE)) return;
  for (const stmt of f.sf.statements)
    for (const id of identifiersIn(stmt)) {
      const start = id.getStart(f.sf);
      if (!namesLibraryScope(id) || !isInserted(f.name, start)) continue;
      edits.push({ start, end: (id.parent as QualifiedName).right.getStart(f.sf), text: '' });
    }
}

export function editsOf(
  inputs: EditInputs,
  localNames: ReadonlyMap<Symbol, string>,
  f: ProgramFile,
): Edit[] {
  const edits: Edit[] = [];
  localRenames(inputs, localNames, f, edits);
  declarationEdits(inputs, f, edits);
  useEdits(inputs, f, edits);
  libraryScopeEdits(inputs, f, edits);
  edits.push(...(inputs.plainEdits.get(f) ?? []));
  edits.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Edit[] = [];
  for (const e of edits) {
    const last = out[out.length - 1];
    if (last !== undefined && e.start < last.end) continue;
    out.push(e);
  }
  return out;
}
