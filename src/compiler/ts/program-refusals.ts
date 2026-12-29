import type { Node, SourceFile } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { emittedNameOf } from './declared-name.js';
import { wordsOf, writtenSentence } from './program-refusals/written-sentence.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import type { ProjectedInsertions } from './abstract-const/projected-readers.js';
import type { LinkedFile, LinkedProgram } from './link/types.js';
import {
  causesOf,
  relatedSitesOf,
  setCauses,
  setRelatedSites,
  usesOf,
  type CauseSite,
  type DiagnosticSite,
} from './diagnostic.js';
import {
  mistakesOf,
  reportedAs,
  type Mistake,
  type Span,
  type Mistakes,
} from './program-refusals/mistakes.js';
import { fromExport } from './program-refusals/from-export.js';
import {
  filesReached,
  programEdges,
  importWays,
  type Place,
} from './program-refusals/import-ways.js';

// Why: one compile of a file as its own program serves every program above it, and an editor's
// next keystroke in the importing file asks for none, so the key holds hashes and not texts.
const OWN_PROGRAMS = new Map<string, Mistakes>();
const OWN_PROGRAMS_HELD = 1024;
const OWN_PROGRAMS_RUNNING = new Set<string>();

function hash53(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

interface ProgramError {
  readonly raised: TsCompilerDiagnostic;
  readonly mapped: TsCompilerDiagnostic;
}

const IDENTIFIER = /^[\p{ID_Start}_$][\p{ID_Continue}$\u200c\u200d]*$/u;

function declaresName(node: Node): boolean {
  return (
    isFunctionDeclaration(node) ||
    isClassLikeDeclaration(node) ||
    isInterfaceDeclaration(node) ||
    isTypeAliasDeclaration(node) ||
    isEnumDeclaration(node) ||
    isModuleDeclaration(node) ||
    isTypeParameterDeclaration(node) ||
    isVariableDeclaration(node)
  );
}

export function locateProgramErrors(input: {
  readonly entryName: string;
  readonly linked: LinkedProgram;
  readonly linkedSource: SourceFile;
  readonly roots: ReadonlySet<string>;
  readonly errors: readonly ProgramError[];
  readonly resolve: (from: string, specifier: string) => string | undefined;
  readonly ownProgram: (file: LinkedFile) => readonly TsCompilerDiagnostic[];
  readonly optionsKey: string;
  readonly projected: ProjectedInsertions | undefined;
}): TsCompilerDiagnostic[] {
  const { entryName, linked, linkedSource, roots, errors } = input;
  const files = new Map(linked.files.map((f) => [f.name, f]));

  let renames: ReadonlyMap<string, string> | undefined;
  let spelled: ReadonlySet<string> | undefined;
  const written = (message: string): string => {
    if (renames === undefined) {
      const found = new Map<string, string>();
      const visit = (node: Node): void => {
        if (isIdentifier(node)) {
          const parent = node.parent as Node & { readonly name?: Node };
          if (parent.name !== node || !declaresName(parent)) return;
          const m = linked.map(node.getStart(linkedSource), node.getEnd());
          const text = m?.file.sourceFile.text.slice(m.start, m.end);
          if (text !== undefined && text !== node.text && IDENTIFIER.test(text)) {
            found.set(node.text, text);
            const emitted = emittedNameOf(parent, node.text);
            const around = emitted.slice(0, emitted.length - node.text.length);
            found.set(emitted, `${around}${text}`);
          }
          return;
        }
        node.forEachChild(visit);
      };
      visit(linkedSource);
      for (const [name, constant] of linked.placed) {
        if (name !== constant.written) found.set(name, constant.written);
      }
      for (const [name, { text }] of linked.made.names) found.set(name, text);
      renames = found;
    }
    if (renames.size === 0) return message;
    spelled ??= wordsOf(linkedSource.text);
    return writtenSentence(message, renames, spelled);
  };

  const edges = programEdges(linked, input.resolve);
  const reachedFrom = filesReached(edges);
  const ownKeys = new Map<string, string>();
  const textHashes = new Map<string, string>();
  const textHash = (name: string): string => {
    let h = textHashes.get(name);
    if (h === undefined) {
      const text = files.get(name)?.sourceFile.text ?? '';
      const inserted = JSON.stringify(input.projected?.(name)) ?? '';
      h = `${hash53(text)}${hash53(text, 1)}${hash53(inserted)}`;
      textHashes.set(name, h);
    }
    return h;
  };
  const ownKey = (file: LinkedFile): string => {
    const had = ownKeys.get(file.name);
    if (had !== undefined) return had;
    const read: string[] = [];
    const seen = new Set<string>();
    const visit = (name: string): void => {
      if (seen.has(name)) return;
      seen.add(name);
      read.push(`${name}\u0001${textHash(name)}`);
      for (const e of edges(name)) {
        read.push(`${name}\u0002${e.to}`);
        visit(e.to);
      }
    };
    visit(file.name);
    const key = `${input.optionsKey}\u0003${read.join('\u0003')}`;
    ownKeys.set(file.name, key);
    return key;
  };
  const outermost = !OWN_PROGRAMS_RUNNING.has(entryName);
  if (outermost) OWN_PROGRAMS_RUNNING.add(entryName);
  const ownMistake = (
    file: LinkedFile,
    said: TsCompilerDiagnostic,
    place: Span | undefined,
    causes: readonly CauseSite[],
  ): Mistake | undefined => {
    const id = ownKey(file);
    let own = OWN_PROGRAMS.get(id);
    if (own === undefined) {
      if (OWN_PROGRAMS_RUNNING.has(file.name)) return undefined;
      OWN_PROGRAMS_RUNNING.add(file.name);
      try {
        own = mistakesOf(input.ownProgram(file));
      } finally {
        OWN_PROGRAMS_RUNNING.delete(file.name);
      }
      OWN_PROGRAMS.set(id, own);
      if (OWN_PROGRAMS.size > OWN_PROGRAMS_HELD)
        OWN_PROGRAMS.delete(OWN_PROGRAMS.keys().next().value!);
    } else {
      // Why: a hit moves the entry last, so the oldest goes first past OWN_PROGRAMS_HELD.
      OWN_PROGRAMS.delete(id);
      OWN_PROGRAMS.set(id, own);
    }
    return reportedAs(
      own,
      { code: said.code, sentence: said.message, causes },
      said,
      place,
      (name) => files.get(name)?.sourceFile.text,
    );
  };

  const placeIn = (span: Span | undefined): Place | undefined => {
    const file = span && files.get(span.fileName);
    return file && { file, start: span.start, end: span.start + span.length, use: true };
  };

  try {
    const out: TsCompilerDiagnostic[] = [];
    const onUse = new Set<TsCompilerDiagnostic>();
    let ways: ReturnType<typeof importWays> | undefined;
    for (const error of errors) {
      const { raised } = error;
      const site = files.get(error.mapped.fileName);
      const causes = causesOf(raised).flatMap((c) => {
        const m = linked.map(c.start, c.start + c.length);
        return m === undefined
          ? []
          : [{ fileName: m.file.name, start: m.start, length: m.end - m.start }];
      });
      const placed = site ? fromExport(error.mapped, site.sourceFile) : error.mapped;
      const said = written(placed.message);
      const mapped = { ...placed, message: said };
      setCauses(mapped, causes);
      if (mapped.category !== 'error' || site === undefined || mapped.fileName === entryName) {
        out.push(mapped);
        continue;
      }
      const chain: Place[] = [];
      for (const use of usesOf(raised)) {
        const m = linked.map(use.start, use.end);
        if (m === undefined || m.file === site) continue;
        const had = chain.find((c) => c.file === m.file);
        if (had === undefined) chain.push({ file: m.file, start: m.start, end: m.end, use: true });
        else Object.assign(had, { start: m.start, end: m.end });
      }
      const usesElsewhere = chain.length > 0 || causes.length === 0;
      for (const cause of usesElsewhere ? [] : causes) {
        const place = placeIn(cause);
        if (place === undefined || place.file === site) continue;
        if (!chain.some((c) => c.file === place.file)) chain.push(place);
      }
      const top = chain[chain.length - 1];
      ways ??= importWays(entryName, linked, edges);
      for (const step of ways(top?.file.name ?? site.name, top?.start)) {
        if (step.file === site || chain.some((c) => c.file === step.file)) continue;
        chain.push(step);
      }
      const placeOf = (c: Place): Span => ({
        fileName: c.file.name,
        start: c.start,
        length: c.end - c.start,
      });
      const own = ownMistake(site, mapped, mapped, causes);
      if (own !== undefined) {
        const kept = { ...mapped, message: own.sentence };
        setCauses(kept, causes);
        out.push(kept);
        continue;
      }
      let told: Mistake | undefined;
      for (const file of usesElsewhere ? [] : linked.files) {
        const reached = reachedFrom(file.name);
        const holdsBoth =
          reached.has(site.name) && causes.some(({ fileName }) => reached.has(fileName));
        if (file === site || reached.has(entryName) || !holdsBoth) continue;
        told ??= ownMistake(file, mapped, undefined, causes);
      }
      let sentence = told?.sentence ?? mapped.message;
      const owner =
        placeIn(told?.place) ??
        chain.find((c) => {
          if (c.file.name === entryName) return true;
          const reported = ownMistake(c.file, mapped, placeOf(c), causes);
          sentence = reported?.sentence ?? sentence;
          return reported !== undefined;
        }) ??
        chain.find((c) => c.use && roots.has(c.file.name));
      if (owner === undefined) {
        out.push(mapped);
        continue;
      }
      const source = owner.file.sourceFile;
      const s = source.getLineAndCharacterOfPosition(owner.start);
      const e = source.getLineAndCharacterOfPosition(owner.end);
      const moved: TsCompilerDiagnostic = {
        ...mapped,
        message: sentence,
        fileName: owner.file.name,
        start: owner.start,
        length: owner.end - owner.start,
        line: s.line + 1,
        character: s.character + 1,
        endLine: e.line + 1,
        endCharacter: e.character + 1,
      };
      const related: DiagnosticSite = {
        fileName: mapped.fileName,
        start: mapped.start,
        length: mapped.length,
        line: mapped.line,
        character: mapped.character,
        endLine: mapped.endLine,
        endCharacter: mapped.endCharacter,
      };
      const same = out.find(
        (x) =>
          onUse.has(x) &&
          x.fileName === moved.fileName &&
          x.start === moved.start &&
          x.length === moved.length &&
          x.code === moved.code &&
          x.message === moved.message,
      );
      if (same !== undefined) {
        const sites = relatedSitesOf(same);
        if (
          !sites.some(
            (x) =>
              x.fileName === related.fileName &&
              x.start === related.start &&
              x.length === related.length,
          )
        )
          setRelatedSites(same, [...sites, related]);
        continue;
      }
      setRelatedSites(moved, [related]);
      setCauses(moved, causes);
      if (owner.use) onUse.add(moved);
      out.push(moved);
    }
    return out;
  } finally {
    if (outermost) OWN_PROGRAMS_RUNNING.delete(entryName);
  }
}
