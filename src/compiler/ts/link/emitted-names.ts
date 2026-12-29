import type { Identifier } from 'typescript/ast';
import { isTypeAliasDeclaration } from 'typescript/ast/is';
import { GLSL_ES300_RESERVED, WGSL_RESERVED } from '../../../core/reserved-words.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { clashSite } from './clash-site.js';
import { stemOf } from './generated-names.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { KeptUnits } from './keep-units.js';
import { fixedNameOf, isHostName } from './statements.js';
import { declaresTypeAlone } from './units.js';
import type { FixedName, ProgramFile, Unit } from './types.js';

export interface NameBook {
  readonly emitted: Map<string, string>;
  readonly owner: Map<string, ProgramFile>;
  fresh(file: ProgramFile, name: string, isFree?: (candidate: string) => boolean): string;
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
  readonly underMembers: ReadonlySet<string>;
  readonly hiding: ReadonlySet<Identifier>;
  readonly diagnostics: TsCompilerDiagnostic[];
}

export const nameKey = (file: ProgramFile, name: string): string => `${file.name}\0${name}`;

function sharedKeysOf({ units, hiding }: NamingInputs): ReadonlySet<string> {
  return new Set(
    units.flatMap((u) =>
      declaresTypeAlone(u.stmt)
        ? []
        : u.names.filter((id) => hiding.has(id)).map((id) => nameKey(u.file, id.text)),
    ),
  );
}

type KeyOf = (unit: Unit, name: string) => string;

function keysOf({ hiding }: NamingInputs, shared: ReadonlySet<string>): KeyOf {
  return (unit, name) => {
    const key = nameKey(unit.file, name);
    const apart =
      declaresTypeAlone(unit.stmt) &&
      !shared.has(key) &&
      unit.names.some((id) => id.text === name && hiding.has(id));
    return apart ? `${key}\0type` : key;
  };
}

function createNameBook(written: ReadonlySet<string>, keyOf: KeyOf): NameBook {
  const taken = new Set<string>();
  const emitted = new Map<string, string>();
  return {
    emitted,
    owner: new Map(),
    fresh(file, name, isFree = () => true) {
      const base = `${stemOf(file)}_${name}`;
      let candidate = base;
      for (let i = 2; ; i++) {
        if (
          !taken.has(candidate) &&
          !written.has(candidate) &&
          !WGSL_RESERVED.has(candidate) &&
          !GLSL_ES300_RESERVED.has(candidate) &&
          isFree(candidate)
        ) {
          return candidate;
        }
        candidate = `${base}_${i}`;
      }
    },
    reserve: (name) => void taken.add(name),
    isTaken: (name) => taken.has(name),
    emittedName: (unit, name) => emitted.get(keyOf(unit, name)) ?? name,
  };
}

const suppliesHostName = (u: Unit, name: string): boolean =>
  u.names.some((id) => id.text === name && isHostName(u.stmt, id));

const remedyOf = (fixedName: FixedName): string =>
  fixedName === 'binding'
    ? '. To share it, declare it in one file and import it in the other; for two resources, ' +
      'rename one.'
    : '; rename one.';

function fixedNameClash(
  inputs: NamingInputs,
  fixed: FixedName,
  file: ProgramFile,
  id: Identifier,
  owner: ReadonlyMap<string, ProgramFile>,
): boolean {
  const { entry, units, diagnostics } = inputs;
  const { first, file: at, at: node } = clashSite(units, entry, owner, file, id);
  if (units.some((u) => u.file === owner.get(id.text) && suppliesHostName(u, id.text))) {
    diagnostics.push(
      diagnosticInFile(
        at,
        node,
        `"${id.text}" is supplied by the host in "${first.name}", and "${file.name}" declares ` +
          `the ${fixed} "${id.text}": rename the ${fixed}.`,
        TS_CODES.DUPLICATE_SYMBOL,
      ),
    );
    return true;
  }
  const label = fixed === 'binding' ? 'Binding' : fixed === 'override' ? 'Override' : 'Entry point';
  diagnostics.push(
    diagnosticInFile(
      at,
      node,
      `${label} "${id.text}" is ` +
        `declared in both "${first.name}" and "${file.name}". A program is one module, ` +
        `and the host knows ${fixed === 'binding' ? 'a' : 'an'} ${fixed} ` +
        `by its name${remedyOf(fixed)}`,
      TS_CODES.DUPLICATE_SYMBOL,
    ),
  );
  return false;
}

function hiddenUses(inputs: NamingInputs, file: ProgramFile, id: Identifier): void {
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
  const hosts = inputs.units
    .filter((u) => kept.kept.has(u))
    .flatMap((u) =>
      u.names.filter((id) => isHostName(u.stmt, id)).map((id) => ({ file: u.file, name: id.text })),
    );
  const declaring = new Map<string, ProgramFile[]>();
  for (const { file, name } of hosts) declaring.set(name, [...(declaring.get(name) ?? []), file]);
  const emitted = new Map<string, string>();
  for (const [name, files] of declaring) {
    const hidden = [...kept.globals].some(([f, g]) => !files.includes(f) && g.has(name));
    const linked = hidden ? book.fresh(files[0]!, name) : name;
    emitted.set(name, linked);
    book.reserve(linked);
    book.owner.set(linked, files[0]!);
  }
  for (const { file, name } of hosts) book.emitted.set(nameKey(file, name), emitted.get(name)!);
}

export function assignNames(inputs: NamingInputs): { book: NameBook; dropped: Set<Identifier> } {
  const { files, units, kept } = inputs;
  const shared = sharedKeysOf(inputs);
  const keyOf = keysOf(inputs, shared);
  const book = createNameBook(inputs.written, keyOf);
  const reserve = book.reserve;
  const dropped = new Set<Identifier>();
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
          const k = keyOf(u, id.text);
          if (book.emitted.has(k)) continue;
          const clash = book.isTaken(id.text);
          const hides =
            inputs.hiding.has(id) ||
            shared.has(k) ||
            called.has(id.text) ||
            inputs.underMembers.has(k);
          if (!clash && !hides) {
            book.emitted.set(k, id.text);
            reserve(id.text);
            book.owner.set(id.text, f);
            continue;
          }
          const fixed = fixedNameOf(u.stmt, id);
          if (fixed !== undefined && !(clash && fixedNameClash(inputs, fixed, f, id, book.owner))) {
            if (clash) dropped.add(id);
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
