import { SyntaxKind } from 'typescript/ast';
import {
  canHaveModifiers,
  isBindingElement,
  isExportDeclaration,
  isFunctionDeclaration,
  isNamedExports,
  isObjectBindingPattern,
  isParameterDeclaration,
  isShorthandPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { carries } from './carried-statements.js';
import type { CarryInputs } from './carried-statements.js';
import type { NameBook } from './emitted-names.js';
import type { ExportPlan } from './export-plan.js';
import { identifiersIn } from './identifiers.js';
import type { LinkSymbols } from './link-symbols.js';
import { topStatementOf } from './statements.js';
import type { Edit, ProgramFile } from './types.js';
import type { Units } from './units.js';
import type { UseTable } from './uses.js';

export interface EditInputs extends CarryInputs {
  readonly symbols: LinkSymbols;
  readonly units: Units;
  readonly book: NameBook;
  readonly plan: ExportPlan;
  readonly uses: UseTable;
}

function shadowingLocals(inputs: EditInputs, f: ProgramFile): Map<Symbol, string> {
  const { symbols, units, book } = inputs;
  const localNames = new Map<Symbol, string>();
  const ownNames = new Set(
    units.units.filter((u) => u.file === f).flatMap((u) => u.names.map((n) => n.text)),
  );
  for (const stmt of f.sf.statements) {
    if (!carries(inputs, f, stmt)) continue;
    for (const id of identifiersIn(stmt)) {
      const parent = id.parent;
      if (!(
        (isVariableDeclaration(parent) ||
          isParameterDeclaration(parent) ||
          isBindingElement(parent) ||
          isFunctionDeclaration(parent)) &&
        parent.name === id
      ))
        continue;
      const symbol = symbols.symbolAt(id);
      if (symbol === undefined || units.topNameOf(symbol) !== undefined || localNames.has(symbol))
        continue;
      const owner = book.owner.get(id.text);
      if (ownNames.has(id.text) || owner === undefined || owner === f) continue;
      const name = book.fresh(f, id.text);
      book.reserve(name);
      localNames.set(symbol, name);
    }
  }
  return localNames;
}

function localRenames(inputs: EditInputs, f: ProgramFile, edits: Edit[]): void {
  const { symbols } = inputs;
  const localNames = shadowingLocals(inputs, f);
  for (const stmt of f.sf.statements) {
    if (!carries(inputs, f, stmt)) continue;
    for (const id of identifiersIn(stmt)) {
      const parent = id.parent;
      const symbol = isShorthandPropertyAssignment(parent)
        ? symbols.shorthandValueOf(parent)
        : symbols.symbolAt(id);
      const name = symbol === undefined ? undefined : localNames.get(symbol);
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

export function editsOf(inputs: EditInputs, f: ProgramFile): Edit[] {
  const edits: Edit[] = [];
  localRenames(inputs, f, edits);
  declarationEdits(inputs, f, edits);
  useEdits(inputs, f, edits);
  edits.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Edit[] = [];
  for (const e of edits) {
    const last = out[out.length - 1];
    if (last !== undefined && e.start < last.end) continue;
    out.push(e);
  }
  return out;
}
