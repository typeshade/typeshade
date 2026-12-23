import { SyntaxKind } from 'typescript/ast';
import type { Identifier } from 'typescript/ast';
import {
  canHaveModifiers,
  isBindingElement,
  isExportDeclaration,
  isNamedExports,
  isObjectBindingPattern,
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { carries } from './carried-statements.js';
import type { CarryInputs } from './carried-statements.js';
import type { NameBook } from './emitted-names.js';
import type { ExportPlan } from './export-plan.js';
import { identifiersIn } from './identifiers.js';
import type { LinkSymbols } from './link-symbols.js';
import { mayReferTo } from './queried-names.js';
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
  readonly plainEdits: ReadonlyMap<ProgramFile, readonly Edit[]>;
}

function respelledUses({ uses, book }: EditInputs, f: ProgramFile): ReadonlySet<string> {
  const respelled = new Set<string>();
  for (const use of uses.usesOf.get(f) ?? []) {
    const name = book.emittedName(use.unit, use.name);
    if (use.span !== undefined || name !== use.id.text) respelled.add(name);
  }
  return respelled;
}

export interface LocalNames {
  readonly names: ReadonlyMap<Symbol, string>;
  readonly written: ReadonlySet<string>;
}

export function localNamesOf(inputs: EditInputs, files: Iterable<ProgramFile>): LocalNames {
  const { symbols, units, book } = inputs;
  const carried: Identifier[] = [];
  const declaring: { readonly file: ProgramFile; readonly id: Identifier }[] = [];
  for (const f of files) {
    const ownNames = new Set(
      units.units.filter((u) => u.file === f).flatMap((u) => u.names.map((n) => n.text)),
    );
    const respelled = respelledUses(inputs, f);
    for (const stmt of f.sf.statements) {
      if (!carries(inputs, f, stmt)) continue;
      for (const id of identifiersIn(stmt)) {
        carried.push(id);
        if (!declaresLocalName(id, respelled) || ownNames.has(id.text)) continue;
        if ((book.owner.get(id.text) ?? f) !== f) declaring.push({ file: f, id });
      }
    }
  }
  const candidates = new Set(declaring.map(({ id }) => id.text));
  symbols.prefetch(carried.filter((id) => mayReferTo(candidates, id)));
  const names = new Map<Symbol, string>();
  const written = new Set<string>();
  for (const { file, id } of declaring) {
    const symbol = symbols.symbolAt(id);
    if (symbol === undefined || units.topNameOf(symbol) !== undefined || names.has(symbol))
      continue;
    const name = book.fresh(file, id.text);
    book.reserve(name);
    names.set(symbol, name);
    written.add(id.text);
  }
  return { names, written };
}

function localRenames(
  inputs: EditInputs,
  { names, written }: LocalNames,
  f: ProgramFile,
  edits: Edit[],
): void {
  if (names.size === 0) return;
  const { symbols } = inputs;
  for (const stmt of f.sf.statements) {
    if (!carries(inputs, f, stmt)) continue;
    for (const id of identifiersIn(stmt)) {
      if (!symbols.everything && !mayReferTo(written, id)) continue;
      const parent = id.parent;
      const symbol = isShorthandPropertyAssignment(parent)
        ? symbols.shorthandValueOf(parent)
        : symbols.symbolAt(id);
      const name = symbol === undefined ? undefined : names.get(symbol);
      if (name === undefined) continue;
      edits.push({
        start: id.getStart(f.sf),
        end: id.getEnd(),
        text:
          isShorthandPropertyAssignment(parent) ||
          (isBindingElement(parent) &&
            parent.name === id &&
            parent.propertyName === undefined &&
            isObjectBindingPattern(parent.parent))
            ? `${id.text}: ${name}`
            : name,
      });
    }
  }
}

function declarationEdits(inputs: EditInputs, f: ProgramFile, edits: Edit[]): void {
  const { symbols, units, book, plan, entry } = inputs;
  for (const stmt of f.sf.statements) {
    if (!carries(inputs, f, stmt)) continue;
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
        if (name !== id.text)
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
  for (const use of uses.usesOf.get(f) ?? []) {
    const stmt = topStatementOf(use.id);
    if (stmt === undefined || !carries(inputs, f, stmt) || isExportDeclaration(stmt)) continue;
    const name = book.emittedName(use.unit, use.name);
    const node = use.span ?? use.id;
    if (use.span === undefined && name === use.id.text) continue;
    const p = use.id.parent;
    const text =
      isShorthandPropertyAssignment(p) && use.span === undefined ? `${use.id.text}: ${name}` : name;
    edits.push({ start: node.getStart(f.sf), end: node.getEnd(), text });
  }
}

export function editsOf(inputs: EditInputs, localNames: LocalNames, f: ProgramFile): Edit[] {
  const edits: Edit[] = [];
  localRenames(inputs, localNames, f, edits);
  declarationEdits(inputs, f, edits);
  useEdits(inputs, f, edits);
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
