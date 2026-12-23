import { isTypeAliasDeclaration } from 'typescript/ast/is';
import { GLSL_ES300_RESERVED, WGSL_RESERVED } from '../../../core/reserved-words.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { clashSite } from './clash-site.js';
import { stemOf } from './generated-names.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { KeptUnits } from './keep-units.js';
import type { ProgramFile, Unit } from './types.js';

export interface NameBook {
  readonly emitted: Map<string, string>;
  readonly owner: Map<string, ProgramFile>;
  fresh(file: ProgramFile, name: string): string;
  reserve(name: string): void;
  isTaken(name: string): boolean;
  emittedName(unit: Unit, name: string): string;
}

export interface NamingInputs {
  readonly files: readonly ProgramFile[];
  readonly entry: ProgramFile;
  readonly units: readonly Unit[];
  readonly kept: KeptUnits;
  readonly written: ReadonlySet<string>;
  readonly diagnostics: TsCompilerDiagnostic[];
}

export const nameKey = (file: ProgramFile, name: string): string => `${file.name}\0${name}`;

function createNameBook(written: ReadonlySet<string>): NameBook {
  const taken = new Set<string>();
  const emitted = new Map<string, string>();
  return {
    emitted,
    owner: new Map(),
    fresh(file, name) {
      const base = `${stemOf(file)}_${name}`;
      let candidate = base;
      for (let i = 2; ; i++) {
        if (
          !taken.has(candidate) &&
          !written.has(candidate) &&
          !WGSL_RESERVED.has(candidate) &&
          !GLSL_ES300_RESERVED.has(candidate)
        ) {
          return candidate;
        }
        candidate = `${base}_${i}`;
      }
    },
    reserve: (name) => void taken.add(name),
    isTaken: (name) => taken.has(name),
    emittedName: (unit, name) => emitted.get(nameKey(unit.file, name)) ?? name,
  };
}

const isHostUnit = (u: Unit): boolean =>
  u.fixedName === 'host function' || u.fixedName === 'host global';

const remedyOf = (fixedName: Unit['fixedName']): string =>
  fixedName === 'binding'
    ? '. To share it, declare it in one file and import it in the other; for two resources, ' +
      'rename one.'
    : '; rename one.';

function fixedNameClash(
  inputs: NamingInputs,
  unit: Unit,
  file: ProgramFile,
  id: Unit['names'][number],
  owner: ReadonlyMap<string, ProgramFile>,
): boolean {
  const { entry, units, diagnostics } = inputs;
  const { first, file: at, at: node } = clashSite(units, entry, owner, file, id);
  if (inputs.units.some((u) => isHostUnit(u) && owner.get(id.text) === u.file)) {
    const what = unit.fixedName === 'entry point' ? 'entry point' : unit.fixedName!;
    diagnostics.push(
      diagnosticInFile(
        at,
        node,
        `"${id.text}" is supplied by the host in "${first.name}", and "${file.name}" declares ` +
          `the ${what} "${id.text}": rename the ${what}.`,
        TS_CODES.DUPLICATE_SYMBOL,
      ),
    );
    return true;
  }
  const label =
    unit.fixedName === 'binding'
      ? 'Binding'
      : unit.fixedName === 'override'
        ? 'Override'
        : 'Entry point';
  diagnostics.push(
    diagnosticInFile(
      at,
      node,
      `${label} "${id.text}" is ` +
        `declared in both "${first.name}" and "${file.name}". A program is one module, ` +
        `and the host knows ${unit.fixedName === 'binding' ? 'a' : 'an'} ${unit.fixedName} ` +
        `by its name${remedyOf(unit.fixedName)}`,
      TS_CODES.DUPLICATE_SYMBOL,
    ),
  );
  return false;
}

function hiddenUses(inputs: NamingInputs, file: ProgramFile, id: Unit['names'][number]): void {
  for (const [other, g] of inputs.kept.globals) {
    if (other === file) continue;
    for (const use of g.get(id.text) ?? []) {
      inputs.diagnostics.push(
        diagnosticInFile(
          other,
          use,
          `Unknown identifier "${id.text}". Declare it in this file, or import it ` +
            `from another shader module.`,
          TS_CODES.UNKNOWN_NAME,
        ),
      );
    }
  }
}

function claimHostNames(inputs: NamingInputs, book: NameBook): void {
  const { kept } = inputs;
  const hosts = inputs.units.filter((u) => isHostUnit(u) && kept.kept.has(u));
  const declaring = new Map<string, ProgramFile[]>();
  for (const u of hosts)
    for (const id of u.names) declaring.set(id.text, [...(declaring.get(id.text) ?? []), u.file]);
  const emitted = new Map<string, string>();
  for (const [name, files] of declaring) {
    const hidden = [...kept.globals].some(([f, g]) => !files.includes(f) && g.has(name));
    const linked = hidden ? book.fresh(files[0]!, name) : name;
    emitted.set(name, linked);
    book.reserve(linked);
    book.owner.set(linked, files[0]!);
  }
  for (const u of hosts)
    for (const id of u.names) book.emitted.set(nameKey(u.file, id.text), emitted.get(id.text)!);
}

export function assignNames(inputs: NamingInputs): { book: NameBook; dropped: Set<Unit> } {
  const { files, units, kept } = inputs;
  const book = createNameBook(inputs.written);
  const reserve = book.reserve;
  const dropped = new Set<Unit>();
  claimHostNames(inputs, book);
  for (const aliases of [false, true])
    for (const f of files) {
      if (!kept.keptFiles.has(f)) continue;
      const called = new Set<string>();
      for (const [other, g] of kept.globals)
        if (other !== f) for (const n of g.keys()) called.add(n);
      for (const u of units) {
        if (u.file !== f || !kept.kept.has(u)) continue;
        if (isTypeAliasDeclaration(u.stmt) !== aliases) continue;
        for (const id of u.names) {
          const k = nameKey(f, id.text);
          if (book.emitted.has(k)) continue;
          const clash = book.isTaken(id.text);
          const hides = called.has(id.text);
          if (!clash && !hides) {
            book.emitted.set(k, id.text);
            reserve(id.text);
            book.owner.set(id.text, f);
            continue;
          }
          if (
            u.fixedName !== undefined &&
            !(clash && fixedNameClash(inputs, u, f, id, book.owner))
          ) {
            if (clash) dropped.add(u);
            else hiddenUses(inputs, f, id);
            book.emitted.set(k, id.text);
            reserve(id.text);
            continue;
          }
          const name = book.fresh(f, id.text);
          book.emitted.set(k, name);
          reserve(name);
          book.owner.set(name, f);
        }
      }
    }
  return { book, dropped };
}
