import type { Statement } from 'typescript/ast';
import { directiveStatementOf } from '../directive-statement.js';
import { carries } from './carried-statements.js';
import type { CarryInputs } from './carried-statements.js';
import { declaresBinding } from './statements.js';
import type { ExportPlan } from './export-plan.js';
import type { PlainConstant } from './plain-constants.js';
import type { Edit, LinkedFile, MappedSpan, Piece, PlacedObject, ProgramFile } from './types.js';

export interface EmitInputs extends CarryInputs {
  readonly files: readonly ProgramFile[];
  readonly keptFiles: ReadonlySet<ProgramFile>;
  readonly plan: ExportPlan;
  readonly editsByFile: ReadonlyMap<ProgramFile, readonly Edit[]>;
  readonly linkedOf: ReadonlyMap<ProgramFile, LinkedFile>;
  readonly constants: readonly PlainConstant[];
}

export interface LinkedText {
  readonly source: string;
  readonly bindingSpans: ReadonlyMap<Statement, { readonly start: number; readonly end: number }>;
  map(start: number, end: number): MappedSpan | undefined;
  readonly objects: readonly PlacedObject[];
}

function pieceAtOffset(pieces: readonly Piece[], offset: number): Piece | undefined {
  let lo = 0;
  let hi = pieces.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = pieces[mid]!;
    if (offset < p.at) hi = mid - 1;
    else if (offset >= p.at + p.length) lo = mid + 1;
    else return p;
  }
  return undefined;
}

export function emitLinkedText(inputs: EmitInputs): LinkedText {
  const { entry, files, keptFiles, plan, editsByFile } = inputs;
  const pieces: Piece[] = [];
  let text = '';
  const write = (s: string, file: ProgramFile | undefined, anchor?: Piece['anchor']): void => {
    if (s.length === 0) return;
    pieces.push({
      at: text.length,
      length: s.length,
      file,
      from: 0,
      ...(anchor ? { anchor } : {}),
    });
    text += s;
  };
  const copy = (f: ProgramFile, from: number, to: number): void => {
    if (to <= from) return;
    pieces.push({ at: text.length, length: to - from, file: f, from });
    text += f.sf.text.slice(from, to);
  };
  const writeStatement = (f: ProgramFile, stmt: Statement): void => {
    const start = stmt.getStart(f.sf);
    const end = stmt.getEnd();
    let at = start;
    for (const e of editsByFile.get(f) ?? []) {
      if (e.start < start || e.end > end) continue;
      copy(f, at, e.start);
      if (e.text.length > 0) write(e.text, f, { start: e.start, end: e.end });
      at = e.end;
    }
    copy(f, at, end);
    write('\n', f, { start: end, end });
  };

  const entryDirective = directiveStatementOf(entry.sf);
  write('"use typeshade";\n', entry, {
    start: entryDirective?.getStart(entry.sf) ?? 0,
    end: entryDirective?.getEnd() ?? 0,
  });
  const objects: PlacedObject[] = [];
  for (const c of inputs.constants) {
    const from = text.length;
    write(`${c.text}\n`, c.file, c.anchor);
    if (c.object === undefined) continue;
    const at = { from, to: text.length, file: inputs.linkedOf.get(c.file)! };
    objects.push({ read: c.read, ...c.object, ...at });
  }
  const bindingSpans = new Map<Statement, { start: number; end: number }>();
  for (const f of files) {
    if (!keptFiles.has(f)) continue;
    for (const stmt of f.sf.statements) {
      if (!declaresBinding(stmt) || !carries(inputs, f, stmt)) continue;
      const start = text.length;
      writeStatement(f, stmt);
      bindingSpans.set(stmt, { start, end: text.length });
    }
  }
  const placed = new Set<ProgramFile>();
  const place = (f: ProgramFile): void => {
    if (placed.has(f)) return;
    placed.add(f);
    for (const dep of f.imports) place(dep);
    if (!keptFiles.has(f)) return;
    for (const stmt of f.sf.statements) {
      if (!declaresBinding(stmt) && carries(inputs, f, stmt)) writeStatement(f, stmt);
    }
  };
  for (const f of files) if (f.root && f !== entry) place(f);
  place(entry);
  for (const item of plan.exportList) {
    write(`${item.text}\n`, entry, { start: item.at.getStart(entry.sf), end: item.at.getEnd() });
  }

  const map = (start: number, end: number): MappedSpan | undefined => {
    const first = pieceAtOffset(pieces, start) ?? pieceAtOffset(pieces, start - 1);
    if (first === undefined || first.file === undefined) return undefined;
    const from =
      first.anchor !== undefined
        ? first.anchor.start
        : first.from + Math.min(start - first.at, first.length);
    const endOf = (p: Piece, offset: number): number =>
      p.anchor !== undefined ? p.anchor.end : p.from + Math.min(offset - p.at, p.length);
    let to = from;
    if (end > start) {
      const last = pieceAtOffset(pieces, end - 1);
      to =
        last !== undefined && last.file === first.file
          ? endOf(last, end)
          : endOf(first, first.at + first.length);
    }
    return { file: inputs.linkedOf.get(first.file)!, start: from, end: Math.max(from, to) };
  };
  return { source: text, bindingSpans, map, objects };
}
