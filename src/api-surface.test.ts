// ═══ The public API surface is a COMMITTED artifact — a change to it is a diff (X-GIS #1842) ═══
//
// WHAT THIS IS FOR. The changelog files one entry per squash-merged commit, and that entry's
// text is the commit SUBJECT — a human's summary, not the change's public-surface delta. The
// two come apart constantly: measured when this landed, 114 of the 210 first-parent commits
// touching `shader-dsl/` carry a subject that does not identify the package's change at all
// (100 unparseable → the changelog's `other` bucket, 14 scoped to another package). The
// witness is `b93df528`, whose subject begins `fix(ci)` and which added `linkVariants`,
// `GlLinker`, `VariantLinkResult`, `emitIdentity`, `EmitTarget` and `EmitIdentityInput` to
// `src/index.ts` — six public exports that no reader of the changelog can see.
//
// So the capture unit moves off the subject. A snapshot of the surface is a function of the
// TREE, so it exists at PR time and changes visibly in the diff: an export cannot join,
// leave, or change shape without the author updating this file and a reviewer seeing it.
//
// WHY THIS IS NOT X-GIS #1653's REJECTED STALENESS GATE. That rejection (emit-changelog.ts:26-31)
// is about the CHANGELOG: an entry's text is the squash subject, which does not exist until
// the merge happens, so a PR-time check has nothing to check. It is exactly right, and it
// does not reach this file — nothing here reads a commit, a subject, or a history.
//
// WHAT IT DOES NOT DO. It is not semver and does not try to be: X-GIS #1681 dropped the version
// story when increment C re-scoped to the subtree mirror, and a submodule pins a SHA. What a
// consumer gets instead is strictly more precise than a version number — `git diff` over two
// mirror SHAs of THIS FILE is the exact list of what changed for them.
//
// WHY ITS OWN READER, next to api-doc-coverage.test.ts's. The two measure different
// quantities — "is it documented" versus "what shape is it" — and that file's reader is
// deliberately shaped for its own question (keyed by definition site, because 195 definitions
// are reachable from two or more subpaths, which is the right key for a doc obligation and
// the WRONG one here: a symbol moving from `.` to `./dev` is a breaking change that
// definition-keying hides). They are not two authorities over one fact. What they do share is
// the list of API subpaths (`api-subpaths.ts`, one copy for both), the compiler-API approach
// and the hardcoded compilerOptions.
//
// ON THE HARDCODED OPTIONS, MEASURED RATHER THAN INHERITED. api-doc-coverage.test.ts records
// `moduleResolution: 'classic'` as a silent kill switch that dropped `.` from 284 exports to
// 91 with zero diagnostics. Re-measured on THIS tree while building this file, that no longer
// reproduces: Bundler, Classic and Node10 all resolve identically — 355 / 33 / 17 / 222 —
// because X-GIS #1825 gave every relative import an explicit `.js` specifier, which is exactly what
// classic resolution needed. The options stay hardcoded anyway: the property worth having is
// that the measured surface cannot move because a tsconfig moved, and that must not depend on
// the specifier migration staying complete. So do not reach for `moduleResolution` when this
// gate misbehaves — S1's message names what to check instead, and the cut that proves S1
// works is a broken ENTRY PATH, not a resolution mode.
//
// ONE SNAPSHOT, SEVERAL TYPESCRIPTS (#259). The snapshot is baked with the TypeScript that
// package.json pins, and CI reads it with the newest 5.x and with 6.0 too, the versions the
// editors that load the compiler ship (`typecheck + unit (TypeScript X)` in
// `.github/workflows/ci.yml`). What the checker prints for a type moved twice across them: 5.7
// made the typed arrays generic and prints `Uint8Array<ArrayBufferLike>` where 5.6 printed
// `Uint8Array`, and 6.0 turned `strict` on by default, so an optional member printed
// `| undefined` (166 lines of this snapshot). Both are settled in the reader, in `strict: false`
// and in `typeText`, so the file stays byte for byte what it was and nobody re-bakes it to make
// a version pass. The arms of 'the reader prints the same on every TypeScript CI runs' hold each
// of the two. A third change in a later release is the same kind of finding: its leg goes red
// and the fix is here, unless the surface itself moved.
//
// RE-BAKE (an intentional surface change): update the snapshot alongside the code change —
//   bun run bake:api-surface
// — and commit the diff. That diff IS the record; a reviewer reads it instead of trusting a
// subject line.
//
// Verifies: Rule 11.6 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.17 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.19 (the arms at the end of this file).

import { afterAll, describe, it, expect } from 'bun:test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScriptTarget } from 'typescript/ast';
import { isConditionalTypeNode, isTypeAliasDeclaration } from 'typescript/ast/is';
import {
  ModuleKind,
  ModuleResolutionKind,
  SymbolFlags,
  TypeFlags,
  TypeFormatFlags,
} from 'typescript/sync';
import type { Project, RawCompilerOptions, Symbol, Type } from 'typescript/sync';
import { openProject } from './compiler/ts/program/open-project.js';
import { parseSourceFile } from './compiler/ts/program/source-file.js';
import { API_SUBPATHS } from './api-subpaths.js';
import { parseProposal } from '../scripts/changes.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8')) as {
  name: string;
  exports: Record<string, string | { readonly typeshade: string; readonly default: string }>;
};

const { version } = JSON.parse(
  readFileSync(join(PKG, 'node_modules', 'typescript', 'package.json'), 'utf8'),
) as { version: string };

const SNAPSHOT = join(PKG, 'src', '__api__', 'surface.md');
const UPDATE = process.env.UPDATE_API_SURFACE === '1';
const REBAKE = 'bun run bake:api-surface';

// The subpaths snapshotted here are `API_SUBPATHS` from `api-subpaths.ts`, the one list
// api-doc-coverage.test.ts reads too, so the two gates cannot cover different subpaths. Arm A5
// there pins that list, with `NOT_API_SUBPATHS`, against `package.json` `exports` by set
// equality: every subpath the manifest exports is either snapshotted here and doc-checked there,
// or listed as not API with the reason. Nothing in THIS file checks the list against the
// manifest, and `bun run bake:api-surface` runs this file alone, so it is A5, in `bun run test`,
// that fails on a subpath nobody classified.

/** Floors for the "did the reader read anything" arm. DELIBERATELY well under the real counts,
 *  which this reader measured at 355 / 33 / 17 / 222 when it landed. (Do not read those as
 *  api-doc-coverage.test.ts's 284 / 33 / 17 / 193 gone stale: that file counts the same `.`
 *  and `./core/ir` surface at an older commit, and its own arms pin its numbers.) This arm
 *  answers "is the reader alive"; the snapshot diff answers "did the surface change". A floor
 *  set AT the true count would make every legitimate removal fail HERE — in the arm whose
 *  message says the reader is broken — instead of in the snapshot diff, which is the only arm
 *  that can name what actually moved. */
const FLOOR: Readonly<Record<string, number>> = {
  '.': 200,
  './compute': 3,
  './dev': 20,
  './debug': 4,
  './emit-prod': 10,
  './vite': 2,
  './wasm': 1,
  './runtime': 10,
  './emit': 1,
  './fuse': 3,
  './compiler': 25,
  './core/ir': 120,
  './language-service': 15,
  // The common modules (change 0072, Rule 11.20): the host face of each is an API subpath.
  './algorithms': 40,
  './random': 5,
};

// ── the reader ──────────────────────────────────────────────────────────────────────────
/** The host entry of a subpath: its string target, or the `default` condition of a shader package
 *  subpath (`./algorithms`, `./random`: change 0072), whose `typeshade` condition names the shader
 *  module a `"use typeshade"` file imports. */
const entryFile = (sub: string): string => {
  const target = manifest.exports[sub];
  const file = typeof target === 'string' ? target : target.default;
  return join(PKG, file.replace(/^\.\//, ''));
};
const READER_OPTIONS: RawCompilerOptions = {
  target: ScriptTarget.ES2022,
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  noEmit: true,
  skipLibCheck: true,
  // TypeScript 6.0 made `strict` default to true, and the compiler API follows: a member
  // `x?: T` printed as `x?: T | undefined`, and 166 lines of the snapshot moved with the tree
  // unchanged (#259). It was baked with `strict` off, which was every version's default until
  // then, so the reader says so.
  strict: false,
  types: [],
};

/** A source of the reader's own, served from memory and named like a file no export reaches, so
 *  it can appear in no snapshot. The arms of 'the reader prints the same on every TypeScript CI
 *  runs' read it through the reader's own functions to say what it prints for the two things
 *  that moved with the TypeScript version, and the arms of 'the reader sorts a union and leaves a
 *  conditional type as written' say what it prints for a union and for a conditional type.
 *  Slashes are forward because TypeScript hands its host a normalised path, and a `join` on
 *  Windows would not match it. */
const PROBE_FILE = `${PKG.split(sep).join('/')}/src/__api__/reader-probe.ts`;
const PROBE_SOURCE = [
  'export declare function typedArrays(input: Float32Array, view: ArrayBufferView): Promise<Uint32Array>;',
  'export interface OptionalMembers { count?: number; note?: string }',
  // The literals are new to the program, so TypeScript lists each union in the order written here
  // (it lists the members in the order it first made them), and a sort can be seen to act (#924).
  'export type Branches<T> = T extends string ? "cond-b" | "cond-a" : "cond-d" | "cond-c";',
  'interface Zeta { z: 1 }',
  'interface Alpha { a: 1 }',
  'export type Unordered = string | Zeta | number | Alpha | boolean;',
].join('\n');
const reader = openProject({
  files: [{ fileName: PROBE_FILE, text: PROBE_SOURCE }],
  rootFiles: [...API_SUBPATHS.map(entryFile), PROBE_FILE],
  compilerOptions: READER_OPTIONS,
  disk: 'read',
});
afterAll(() => reader.close());
const FORMAT = TypeFormatFlags.NoTruncation;
/** For a DECLARED type. `InTypeAlias` tells the printer it is printing the alias's own
 *  right-hand side, so it spells the type out instead of echoing the alias name. Without it
 *  34 aliases rendered as themselves — `DeclarableCapability  type  DeclarableCapability` —
 *  which is a stable, diffable line carrying no information at all, on exactly the types
 *  (`Capability`, `DeclarableCapability`) whose admitted members are the contract. */
const FORMAT_DECLARED = FORMAT | TypeFormatFlags.InTypeAlias;

interface Export {
  /** The name as a consumer imports it. */
  readonly name: string;
  /** Package-relative file the definition lives in — `<home>#<name>` is the shape key. */
  readonly home: string;
  readonly kind: string;
  /** One line describing the shape: a signature, a member list, or a spelled-out type. */
  readonly shape: string;
}

/** Order matters: a class is also a value, and an enum is also a variable. */
function kindOf(sym: Symbol): string {
  const f = sym.flags;
  if (f & SymbolFlags.Class) return 'class';
  if (f & SymbolFlags.Interface) return 'interface';
  if (f & SymbolFlags.TypeAlias) return 'type';
  if (f & SymbolFlags.Enum) return 'enum';
  if (f & SymbolFlags.Function) return 'function';
  if (f & SymbolFlags.Variable) return 'const';
  return 'value';
}

/** A symbol-keyed member is named `__@<symbol>@<id>` internally, and that id moves with the
 *  TypeScript version — `FuncDecl`'s `ASSEMBLED_AS` slot arrived as `__@ASSEMBLED_AS@740`.
 *  Rendered as `[ASSEMBLED_AS]` it is both the source spelling and version-stable. */
const memberName = (name: string): string => name.replace(/^__@(.+)@\d+$/, '[$1]');

function memberText(project: Project, prop: Symbol): string {
  const { checker } = project;
  const decl = (prop.valueDeclaration ?? prop.declarations[0])?.resolve(project);
  const type =
    decl === undefined
      ? '<no-declaration>'
      : typeText(project, checker.getTypeOfSymbolAtLocation(prop, decl), FORMAT);
  // The `?` is load-bearing: X-GIS #1670 made `Reflection.requiredFeatures` REQUIRED, which broke
  // every hand-built literal. That change is invisible in a name-only snapshot.
  const optional = prop.flags & SymbolFlags.Optional ? '?' : '';
  return `${memberName(prop.name)}${optional}: ${type}`;
}

/** One line of shape. Members are SORTED — declaration order is not part of an object type's
 *  contract, so ordering churn would be diff noise that trains a reviewer to skim.
 *
 *  MEMBERS ARE EXPANDED ONLY FOR AN OBJECT TYPE, and that guard is not defensive coding — it
 *  is a measured bug. `getPropertiesOfType` on a union of string literals returns the APPARENT
 *  members of `String`, so `DeclarableCapability` — the X-GIS #1681 A2 type whose entire purpose is
 *  which capabilities it admits — rendered as 3 KB of `anchor`/`at`/`charAt`, with its actual
 *  members nowhere in the line. Worse for a snapshot, that junk carried `__@iterator@173`,
 *  whose number is a compiler-internal symbol id: it moves with the TypeScript version and
 *  would have re-baked this file on an unrelated dependency bump.
 *
 *  Nothing is truncated. `NoTruncation` makes a big const-asserted table (CODES) a long line,
 *  and a long line is the right trade: TypeScript's default cut-off would put a blind spot in
 *  exactly the region this gate claims to watch, and a diagnostic code joining `CODES` is a
 *  real change to what a consumer branches on. */
/** Every run of number literals joined by ` | `, `3 | 2 | 4`, in ascending order, wherever it
 *  stands in the printed form: a nested union too, which {@link typeText}'s top-level sort does
 *  not reach. A run of number literals is a set of numbers, so sorting it loses nothing, and
 *  TypeScript's order for one follows which file of the program first made each literal type:
 *  moving an import re-spelled `matT`'s `cols: 2 | 3 | 4` as `3 | 2 | 4` with `types.ts`
 *  unchanged. */
function sortNumberRuns(printed: string): string {
  return printed.replace(/(?<![\w.$])-?\d+(?: \| -?\d+)+(?![\w.$])/g, (run) =>
    run
      .split(' | ')
      .sort((a, b) => Number(a) - Number(b))
      .join(' | '),
  );
}

/** Whether `s` closes every `{`, `(`, `[` and `<` that it opens. */
function balanced(s: string): boolean {
  let depth = 0;
  for (const ch of s) {
    if (ch === '{' || ch === '(' || ch === '[' || ch === '<') depth++;
    else if (ch === '}' || ch === ')' || ch === ']' || ch === '>') depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
}

/** Whether the printed form is, as a whole, a conditional type: `T extends X ? A | B : C | D`.
 *  The TypeScript parser decides, not a pattern: ` extends ` and ` ? ` also stand inside a union
 *  member that TypeScript put in parentheses, and in the type parameters of a signature. */
function isConditionalType(printed: string): boolean {
  if (!printed.includes(' extends ') || !printed.includes(' ? ')) return false;
  const [alias] = parseSourceFile('printed.ts', `type T = ${printed};`).statements;
  return alias !== undefined && isTypeAliasDeclaration(alias) && isConditionalTypeNode(alias.type);
}

/** The members of a printed form that is a ` | ` join to sort, and `undefined` for any other
 *  form. This is the one rule for what {@link typeText} sorts and what {@link topLevelUnions}
 *  expects to find sorted. It is not a join when
 *
 *  - the text has no ` | ` at all,
 *  - the text is a conditional type (#924), whose ` | `s join the members of its branches, or
 *  - the parts of the split are not balanced (see {@link typeText}). */
function unionMembers(printed: string): string[] | undefined {
  if (!printed.includes(' | ') || isConditionalType(printed)) return undefined;
  const parts = printed.split(' | ');
  return parts.every(balanced) ? parts : undefined;
}

/** The printed form of a type, with a UNION's members sorted (#61).
 *
 *  TypeScript's constituent order for a union is a function of the whole program, not of the
 *  declaration: adding `./debug` to `API_SUBPATHS` re-spelled `TypeshadeSymbolKind` from
 *  `"function" | "struct" | "variable" | …` to `"function" | "struct" | "entry" | "variable" | …`
 *  while `src/language-service/types.ts` was byte-identical on both sides. Both trees were
 *  individually stable under a re-bake, so nothing was wrong — but every future subpath
 *  addition would have shuffled unrelated rows into its own surface diff, which is exactly the
 *  noise that trains a reviewer to skim the one file this gate exists to have read.
 *
 *  A union's members are a SET, so sorting them loses nothing. The guard is the BALANCE check:
 *  reorder only when splitting the printed form on ` | ` yields parts that are each balanced in
 *  `{}`, `()`, `[]` and `<>`. A printed form whose separator sits inside a member — `{ a: x | y }
 *  | z` — splits into unbalanced pieces and is left exactly as TypeScript printed it. So is
 *  anything that does not print as a ` | ` join at all: `boolean` is internally `false | true`
 *  and prints as one word, an enum prints as its name, and both fall through untouched.
 *
 *  A CONDITIONAL TYPE IS NO UNION (#924). `T extends X ? A | B : C | D` is one type, and its
 *  ` | `s join the members of its branches. The pieces of a split there are balanced
 *  (`T extends X ? A`, `B : C`, `D`), and sorting them wrote `B : C | D | T extends X ? A`.
 *  {@link unionMembers} does not offer such a text, so a conditional type prints as TypeScript
 *  wrote it. TypeScript puts a conditional type that is a member of a union in parentheses, so a
 *  union of conditional types is still sorted. A run of number literals inside a conditional
 *  type is still sorted in place by {@link sortNumberRuns}, as it is anywhere else.
 *
 *  Sorted by the default comparator, not `localeCompare`: this is machine output compared byte
 *  for byte by the snapshot, and a locale-aware collation reorders punctuation in ways that
 *  read as arbitrary (`"read_write"` before `"read"`).
 *
 *  WHAT IS NOT COVERED, measured rather than assumed: a union NESTED inside a larger printed
 *  form keeps TypeScript's order, unless it is a run of number literals, which
 *  {@link sortNumberRuns} sorts wherever it stands, because the separator that would split it is not at the top
 *  level — 27 of them today, every one inside a function signature (`stage?: "vertex" |
 *  "fragment"` within a parameter list). Sorting those needs the signature rebuilt from the
 *  type rather than post-processed as text, which is a different change. The measured effect
 *  of this one is what #61 asked for: adding or removing a subpath now moves only that
 *  subpath's own rows, where before it re-spelled `TypeshadeSymbolKind`. */
function typeText(project: Project, type: Type, format: TypeFormatFlags): string {
  // TypeScript 5.7 made the typed arrays generic and prints their default type argument,
  // `Uint8Array<ArrayBufferLike>`, where 5.6 printed `Uint8Array`. The default says nothing the
  // name does not, so it is dropped, and one snapshot reads the same on every TypeScript CI
  // runs (#259).
  const printed = sortNumberRuns(
    project.checker.typeToString(type, undefined, format).replace(/<ArrayBufferLike>/g, ''),
  );
  const parts = unionMembers(printed);
  return parts === undefined ? printed : [...parts].sort().join(' | ');
}

function shapeOf(project: Project, sym: Symbol): string {
  const { checker } = project;
  const f = sym.flags;
  if (f & (SymbolFlags.Interface | SymbolFlags.TypeAlias | SymbolFlags.Class)) {
    const declared = checker.getDeclaredTypeOfSymbol(sym);
    if (declared.flags & TypeFlags.Object) {
      const props = checker.getPropertiesOfType(declared);
      if (props.length > 0)
        return `{ ${props
          .map((prop) => memberText(project, prop))
          .sort()
          .join('; ')} }`;
    }
    // A union, an intersection, a primitive alias, or an empty shape — spell the type itself.
    return typeText(project, declared, FORMAT_DECLARED);
  }
  const decl = sym.declarations[0]?.resolve(project);
  if (decl === undefined) return '<no-declaration>';
  return typeText(project, checker.getTypeOfSymbolAtLocation(sym, decl), FORMAT);
}

/** What one file of the program exports, as an API subpath's entry is read. */
function exportsOfFile(project: Project, file: string): readonly Export[] {
  const { checker } = project;
  const sf = project.program.getSourceFile(file);
  if (sf === undefined) return [];
  const mod = checker.getSymbolAtLocation(sf);
  if (mod === undefined) return [];
  return checker
    .getExportsOfModule(mod)
    .map((sym) => {
      let target = sym;
      if (sym.flags & SymbolFlags.Alias) {
        try {
          target = checker.getAliasedSymbol(sym);
        } catch {
          /* an unresolvable alias keeps its own symbol — it is still a real export */
        }
      }
      const decl = target.declarations[0]?.resolve(project);
      const home =
        decl === undefined
          ? '<no-declaration>'
          : relative(PKG, decl.getSourceFile().fileName).replace(/\\/g, '/');
      return { name: sym.name, home, kind: kindOf(target), shape: shapeOf(project, target) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const exportsOf = (project: Project, sub: string): readonly Export[] =>
  exportsOfFile(project, entryFile(sub));

const perSubpath = reader.use(
  (project) =>
    new Map<string, readonly Export[]>(API_SUBPATHS.map((s) => [s, exportsOf(project, s)])),
);

/** Every top-level ` | ` join in a rendered shape, as its members. A nested union (inside a
 *  signature or an object type) is not one of these, and a conditional type is not one either
 *  (#924) — see `typeText`. */
function topLevelUnions(text: string): string[][] {
  const out: string[][] = [];
  for (const line of text.split('\n')) {
    const parts = unionMembers(line.split('  ').slice(2).join('  '));
    if (parts !== undefined) out.push(parts);
  }
  return out;
}

/** Shapes keyed by DEFINITION, so a symbol reachable from three subpaths is described once.
 *  The per-subpath name lists above are what answer "importable from where". */
const shapes = new Map<string, Export>();
for (const defs of perSubpath.values()) for (const d of defs) shapes.set(`${d.home}#${d.name}`, d);

function render(): string {
  const lines: string[] = [
    `# ${manifest.name} — public API surface`,
    '',
    'GENERATED FILE — do not hand-edit. Re-bake with `' + REBAKE + '` and commit the diff.',
    '',
    'Every symbol a consumer can import, per `package.json` `exports` subpath, followed by one',
    'line of shape per definition. `src/api-surface.test.ts` fails when this file and',
    'the tree disagree, so a public-surface change cannot land without appearing in a diff —',
    'which is what the changelog, filing one entry per commit SUBJECT, cannot show (X-GIS #1842).',
    '',
    'This is not a version. A mirror consumer pins a SHA (X-GIS #1681), and `git diff` over two SHAs',
    'of this file is the exact list of what changed for them.',
    '',
  ];
  for (const sub of API_SUBPATHS) {
    const defs = perSubpath.get(sub) ?? [];
    lines.push(`## \`${sub}\` — ${defs.length} exports`, '', '```');
    for (const d of defs) lines.push(d.name);
    lines.push('```', '');
  }
  lines.push(`## Shapes — ${shapes.size} definitions`, '', '```');
  for (const key of [...shapes.keys()].sort()) {
    const d = shapes.get(key);
    if (d !== undefined) lines.push(`${key}  ${d.kind}  ${d.shape}`);
  }
  lines.push('```', '');
  return lines.join('\n');
}

// ── the arms ────────────────────────────────────────────────────────────────────────────
// S1 runs FIRST and asserts the QUANTITY THE READER MOVES, not the snapshot comparison that
// is downstream of it. Without it a reader that resolves nothing produces an empty document,
// the re-bake writes that empty document, and the gate is green over a surface it can no
// longer see — passing identically whether the package exports 527 symbols or zero.
describe('the reader sees the surface at all', () => {
  it('resolves every API subpath to a plausible number of exports', () => {
    for (const sub of API_SUBPATHS) {
      const count = (perSubpath.get(sub) ?? []).length;
      expect(
        count,
        `${sub}: ${count} exports resolved, floor is ${FLOOR[sub]} — the READER is broken, ` +
          'not the manifest, and re-baking would write a snapshot over a surface it can no ' +
          `longer see. Check that \`${manifest.exports[sub]}\` still exists and is still the ` +
          "subpath's entry in package.json `exports`; a path this reader cannot resolve is " +
          'the cut that was used to prove this arm fires.',
      ).toBeGreaterThanOrEqual(FLOOR[sub]);
    }
  });

  it('describes every export it found — no blank kinds, no blank shapes', () => {
    // A reader that enumerated names but failed to type them would still clear S1 and would
    // still produce a stable, diffable, WORTHLESS snapshot.
    for (const [sub, defs] of perSubpath) {
      for (const d of defs) {
        expect(d.name, `${sub}: an export with an empty name`).not.toBe('');
        expect(d.kind, `${sub}#${d.name}: no kind`).not.toBe('');
        expect(d.shape, `${sub}#${d.name}: no shape`).not.toBe('');
      }
    }
  });

  it('prints every top-level union with its members SORTED (#61)', () => {
    // A union's members are a set, and TypeScript's order for them is a function of the whole
    // program rather than of the declaration — so without this, adding a subpath shuffles
    // unrelated rows into its own surface diff. Measured before the fix: adding `./debug`
    // re-spelled `TypeshadeSymbolKind` while its source file was byte-identical.
    const unions = topLevelUnions(render());
    expect(
      unions.length,
      'no top-level union found — the reader, not the surface, is broken',
    ).toBeGreaterThan(20);
    const unsorted = unions.filter((parts) => parts.join('|') !== [...parts].sort().join('|'));
    expect(unsorted.map((p) => p.join(' | '))).toEqual([]);
  });

  it('prints every run of number literals in ascending order, nested ones too', () => {
    // TypeScript orders a union's number literals by which file first made each literal type,
    // so an import moved in one file re-spelled `matT`'s `cols: 2 | 3 | 4` as `3 | 2 | 4`.
    const runs = [...render().matchAll(/(?<![\w.$])-?\d+(?: \| -?\d+)+(?![\w.$])/g)].map((m) =>
      m[0].split(' | ').map(Number),
    );
    expect(runs.length, 'no run of number literals found: the reader is broken').toBeGreaterThan(5);
    const unsorted = runs.filter((r) => r.join() !== [...r].sort((a, b) => a - b).join());
    expect(unsorted).toEqual([]);
  });

  it('leaks no compiler-internal symbol id into a shape', () => {
    // A snapshot gate is worth nothing if it re-bakes on its own. `__@iterator@173` — the
    // `173` is an internal symbol id that moves with the TypeScript version — reached the
    // rendered shape of every string-literal union before `shapeOf` gained its object-type
    // guard, and would have turned a dependency bump into a surface change.
    for (const d of shapes.values()) {
      expect(
        d.shape,
        `${d.home}#${d.name}: a compiler-internal id reached the snapshot, which makes it ` +
          're-bake on a TypeScript upgrade. See shapeOf.',
      ).not.toMatch(/__@/);
    }
  });
});

// The snapshot is baked with the TypeScript package.json pins, and CI reads it with the newest 5.x
// and with 6.0 too (`.github/workflows/ci.yml`, #259). The checker's printed form moved twice
// across those versions, and each arm holds the reader to one of the two on the probe source
// above. A leg that goes red here says the READER moved, and does not send anyone to re-bake the
// snapshot on a version it was not baked with.
/** What the reader prints for each export of the probe source, by name. */
const probe = new Map(
  reader.use((project) => exportsOfFile(project, PROBE_FILE)).map((d) => [d.name, d.shape]),
);

/** What TypeScript itself prints for an alias of the probe source, before the reader sorts. */
function typeScriptPrints(alias: string): string | undefined {
  return reader.use(({ program, checker }) => {
    const file = program.getSourceFile(PROBE_FILE);
    const module = file && checker.getSymbolAtLocation(file);
    const sym = module && checker.getExportsOfModule(module).find((s) => s.name === alias);
    return (
      sym && checker.typeToString(checker.getDeclaredTypeOfSymbol(sym), undefined, FORMAT_DECLARED)
    );
  });
}

describe('the reader prints the same on every TypeScript CI runs (#259)', () => {
  it('reads the probe source it holds itself to', () => {
    // The two arms below compare text, and a probe that was never read leaves them comparing
    // `undefined` under a message about typed arrays. So first: the source is in the program.
    expect(
      [...probe.keys()].sort(),
      'the probe source is not in the program: PROBE_FILE is not the path TypeScript hands ' +
        'the reader host',
    ).toEqual(['Branches', 'OptionalMembers', 'Unordered', 'typedArrays']);
  });

  it('prints a typed array as the source spells it, without its default type argument', () => {
    expect(
      probe.get('typedArrays'),
      'a typed array was printed with a type argument. TypeScript 5.7 made the typed arrays ' +
        'generic and prints the default, `Uint8Array<ArrayBufferLike>`, where 5.6 printed ' +
        '`Uint8Array`; `typeText` drops it so one snapshot reads the same on every version. ' +
        `This is TypeScript ${version}: fix the reader, do not re-bake the snapshot here.`,
    ).toBe('(input: Float32Array, view: ArrayBufferView) => Promise<Uint32Array>');
  });

  it('prints an optional member without `| undefined`, whatever strict defaults to', () => {
    expect(
      probe.get('OptionalMembers'),
      'an optional member was printed with `| undefined`. TypeScript 6.0 turned `strict` on by ' +
        'default and `x?: T` then prints as `x?: T | undefined`; the snapshot was baked with it ' +
        `off, so the reader says so. This is TypeScript ${version}: fix the reader, do not ` +
        're-bake the snapshot here.',
    ).toBe('{ count?: number; note?: string }');
  });
});

describe('the reader sorts a union and leaves a conditional type as written (#924)', () => {
  const written = 'T extends string ? "cond-a" | "cond-b" : "cond-c" | "cond-d"';

  it('prints a conditional type whose branches are unions as TypeScript wrote it', () => {
    // The case can fail: cut at its ` | `s and sorted, as the reader once did, the text changes
    // (`"cond-a" | "cond-c" : "cond-d" | T extends string ? "cond-b"`).
    expect([...written.split(' | ')].sort().join(' | ')).not.toBe(written);
    expect(typeScriptPrints('Branches')).toBe(written);
    expect(probe.get('Branches')).toBe(written);
  });

  it('still sorts the members of a plain union', () => {
    // The case can fail: TypeScript 7.1 puts the keywords before the names, which is not the
    // sorted order, so a reader that sorts nothing prints another text.
    expect(typeScriptPrints('Unordered')).toBe('string | number | boolean | Alpha | Zeta');
    expect(probe.get('Unordered')).toBe('Alpha | Zeta | boolean | number | string');
  });

  it('does not count the branches of a conditional type as a union to find sorted', () => {
    // `topLevelUnions` reads the rendered snapshot, so a conditional type with unions in its
    // branches would fail the arm that holds every union to sorted order, though it prints right.
    const line = (shape: string): string => `src/a.ts#X  type  ${shape}`;
    expect(topLevelUnions(line(written))).toEqual([]);
    expect(topLevelUnions(line('T extends "a" | "b" ? 1 : 2'))).toEqual([]);
    expect(topLevelUnions(line('"a" | "b"'))).toEqual([['"a"', '"b"']]);
    // A union of conditional types is a union: TypeScript puts each member in parentheses.
    expect(topLevelUnions(line('(T extends 1 ? 2 : 3) | (T extends 4 ? 5 : 6)'))).toEqual([
      ['(T extends 1 ? 2 : 3)', '(T extends 4 ? 5 : 6)'],
    ]);
  });
});

describe('the committed snapshot matches the tree', () => {
  it('has not drifted', () => {
    const rendered = render();
    if (UPDATE) {
      mkdirSync(dirname(SNAPSHOT), { recursive: true });
      writeFileSync(SNAPSHOT, rendered);
      return;
    }
    let committed: string;
    try {
      committed = readFileSync(SNAPSHOT, 'utf8');
    } catch {
      throw new Error(`${relative(PKG, SNAPSHOT)} is missing — bake it with \`${REBAKE}\``);
    }
    // Normalised for the same reason emit-goldens.test.ts normalises: the snapshot is
    // committed text and git may check it out with CRLF, while this renderer only emits LF.
    expect(
      rendered.replace(/\r\n/g, '\n'),
      'the public API surface changed. If that was intended, re-bake with `' +
        REBAKE +
        '` and commit the diff — it is the record of what a consumer has to deal with. ' +
        `(Read by TypeScript ${version}. CI reads the one snapshot under several versions, ` +
        'so a diff that is only how a type is printed is the reader to fix, above, and not a ' +
        'surface to re-bake: #259.)',
    ).toBe(committed.replace(/\r\n/g, '\n'));
  });
});

// Rule 11.19 (change 0060): an author writes `"use typeshade"`, so the root carries no IR
// builder. What the root keeps from `typeshade/core/ir` is its types and these seventeen readers
// over a compiled module; every other value of the subpath (the builder, its node classes, its
// declarators) is the subpath's alone. The arm reads the rule structurally, so a builder value
// added to `core/ir` later cannot reach the root without this arm naming it. The second arm holds
// the subpath to every name the proposal moved, so none of the 209 was lost on the way.
const ROOT_READERS: ReadonlySet<string> = new Set([
  'typeKey',
  'typeEq',
  'stageOf',
  'workgroupSizeOf',
  'workgroupShapeOf',
  'sourceSpanOf',
  'isScalar',
  'isVec',
  'isMat',
  'isVec64',
  'isMat64',
  'isF64',
  'ALL_CAPABILITIES',
  'ALL_STORAGE_TEXTURE_FORMATS',
  'READ_WRITE_STORAGE_FORMATS',
  'WRITE_ONLY_STORAGE_FORMATS',
  'storageFormatFeature',
]);
const isTypeOnly = (d: Export): boolean => d.kind === 'type' || d.kind === 'interface';

describe('the package root exports no IR builder (Rule 11.19)', () => {
  const root = perSubpath.get('.') ?? [];
  const ir = perSubpath.get('./core/ir') ?? [];
  const rootNames = new Set(root.map((d) => d.name));
  const irNames = new Set(ir.map((d) => d.name));
  const moved = parseProposal(
    'changes/0060-builder-off-root.md',
    readFileSync(join(PKG, 'changes', '0060-builder-off-root.md'), 'utf8'),
  ).exportsRemoved;

  it('lists no value of `typeshade/core/ir` at the root but the readers', () => {
    const builderValues = ir.filter((d) => !isTypeOnly(d) && !ROOT_READERS.has(d.name));
    expect(builderValues.length, 'no builder value found: the reader is broken').toBeGreaterThan(
      150,
    );
    expect(builderValues.filter((d) => rootNames.has(d.name)).map((d) => d.name)).toEqual([]);
  });

  it('keeps the IR types and the seventeen readers at the root', () => {
    const kept = ir.filter((d) => isTypeOnly(d) || ROOT_READERS.has(d.name));
    expect(kept.filter((d) => !rootNames.has(d.name)).map((d) => d.name)).toEqual([]);
    expect([...ROOT_READERS].filter((n) => !irNames.has(n))).toEqual([]);
  });

  it('lists every name change 0060 moved at `typeshade/core/ir`, and none at the root', () => {
    expect(moved.length).toBe(209);
    expect(moved.filter((n) => !irNames.has(n))).toEqual([]);
    expect(moved.filter((n) => rootNames.has(n))).toEqual([]);
    expect(ir.length).toBeGreaterThanOrEqual(291);
  });
});
