// ═══ Change proposals: what a change will touch is agreed before it is written, then checked ═══
//
// The gates in this tree catch what a change left behind once it is written. They cannot say,
// before the first line, that a rule change will need the site's constructs page and the editor's
// skill rewritten; that surfaced weeks later, when the site pinned the compiler and its build
// stopped on each stale page in turn. The fix is the practice language projects use for it (an
// RFC, a PEP, a KEP; OpenSpec's change folders): a change of a certain kind starts as a proposal
// that names what it will touch, is agreed, and only then implemented, and the implementation is
// held to what the proposal said.
//
// WHICH CHANGES NEED ONE (changes/README.md). A diff needs a proposal when it:
//
//   rules     changes, adds or removes a `**Rule N.M.**` paragraph of docs/language-design.md
//   exports   adds, removes or reshapes an export in src/__api__/surface.md
//   visible   changes what a repository downstream shows or checks: a numbered section of
//             docs/use-typeshade-surface.md, a diagnostic code (added, removed or renumbered in
//             src/compiler/ts/codes.ts or src/core/diagnostics/codes.ts), or the set of
//             `examples/*.shade.ts`, `examples/hosts/<id>/<id>.shade.ts` and
//             `examples/path/<id>/<id>.shade.ts` files the site's gallery and the Playground
//             list one by one
//   names     adds an author-facing name to src/__api__/author-names.md, the snapshot of every
//             name a `"use typeshade"` file can write (docs/language-design.md §2.1), baked and
//             held by src/author-names.test.ts. A removed name needs no proposal: it is reported,
//             and the snapshot's diff shows it, but a smaller language is the direction wanted.
//
// Anything else (an internal refactor, a test, a fix that changes none of the above) needs none.
//
// WHAT THE CHECK DOES. For a diff that needs one:
//
//   1. It must name its proposal: a `Change: 0012` line in a commit message of the range, and
//      changes/0012-*.md must exist with `status: accepted` (or `implemented`) on the base
//      branch, so the agreement came before the implementation. A change the criteria catch
//      but that truly needs no proposal (a typo inside a rule) says why on a line of its own:
//      `Change: none, <reason>`. It stays in the history.
//   2. What the diff actually touches must be inside what the proposal declared: every rule it
//      changes, every surface section, every export removed or reshaped, every diagnostic code,
//      every example added or removed, every author-facing name added. Something outside is
//      either an undeclared cascade or a proposal to update; either way the check stops. What was declared and is not in this diff
//      is listed as still to do: one proposal may be implemented over several pull requests.
//
// WHY THE COMPILER CANNOT DO IT. A proposal numbered after COMPILER_FIRST_AFTER that adds an
// author-facing name (`names:`) must carry a non-empty `## Why the compiler cannot do it`
// section that is not the template's prompt: what the compiler can decide (an optimization, a
// numerical relaxation, a tuning parameter) is the compiler's work, never an author-facing
// construct, and a proposal whose answer is "the compiler can" is not needed. scripts/changes.test.ts
// applies `compilerFirstProblems` to every proposal on disk.
//
// ONE ID, ONE PROPOSAL. A pull request that adds a proposal (or renames one) under an id the tip of
// the base branch gives to another file fails: two branches that claimed the same next number
// in parallel each pass scripts/changes.test.ts alone (`idCollisions`; 0122, #1037 and #1044).
//
// Where it runs: the shared commit policy (scripts/precommit.ts), the Claude hook
// (scripts/doc-impact.ts --hook), and CI on every pull request.
// A proposal's own shape (front matter, ids, status) is held by scripts/changes.test.ts.
//
// Usage:
//   bun scripts/changes.ts                     working tree against the merge base with main
//   bun scripts/changes.ts --base origin/main  a pull request's range (messages from base..HEAD)
//   bun scripts/changes.ts --staged            the index against HEAD

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, git } from './doc-refs.js';
import {
  atBase,
  atHead,
  changedRules,
  readDiff,
  reshapedExports,
  surface,
  type Diff,
} from './doc-impact.js';
import { parseFront } from './reqs-sync.js';

export const STATUSES = ['draft', 'accepted', 'implemented', 'archived', 'withdrawn'] as const;
export type Status = (typeof STATUSES)[number];

/** The repositories a proposal may name as downstream: the site and the editor, which vendor the
 *  compiler as a submodule; the engine Radiance, which vendors it too (proposal 0064, decision
 *  R28); and the two libraries built on the call layer, TypeNN and TypeCV, which install it from
 *  a tarball (proposal 0071, decision D6, the owner's go-ahead of 2026-10-19). TypeAudio
 *  (`typeaudio`) is a library built on the call layer as TypeNN and TypeCV are; its repository
 *  was created on 2026-11-02 and holds its design only, with no compiler pin yet (it sets its
 *  first pin with its first code). A name is the repository's name under the `typeshade`
 *  organisation. */
export const DOWNSTREAM_REPOS = [
  'typeshade.github.io',
  'vscode-typeshade',
  'radiance',
  'typenn',
  'typecv',
  'typeaudio',
] as const;

export interface Proposal {
  readonly file: string;
  readonly id: string;
  readonly title: string;
  readonly status: Status;
  readonly rules: readonly string[];
  readonly surface: readonly number[];
  readonly exports: readonly string[];
  readonly exportsRemoved: readonly string[];
  readonly codes: readonly string[];
  readonly examples: readonly string[];
  /** Author-facing names the change adds to src/__api__/author-names.md (`Math.x` for a member). */
  readonly names: readonly string[];
  readonly downstream: readonly { repo: string; what: string }[];
}

const DIR = 'changes';
const FILE = /^(\d{4})-[a-z0-9-]+\.md$/;

const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => String(x)).filter((x) => x !== '') : [];

/** A proposal from its text; throws, naming the field, on a shape the process does not take. */
export function parseProposal(file: string, text: string): Proposal {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!m) throw new Error(`${file}: no front matter`);
  const f = parseFront(m[1]!);
  const status = String(f.status ?? '') as Status;
  if (!STATUSES.includes(status))
    throw new Error(`${file}: status must be one of ${STATUSES.join(', ')}`);
  const downstream = (Array.isArray(f.downstream) ? f.downstream : []).map((d) => {
    const o = d as Record<string, unknown>;
    return { repo: String(o.repo ?? ''), what: String(o.what ?? '') };
  });
  return {
    file,
    id: String(f.id ?? '').padStart(4, '0'),
    title: String(f.title ?? ''),
    status,
    rules: list(f.rules),
    surface: list(f.surface).map(Number),
    exports: list(f.exports),
    exportsRemoved: list(f['exports-removed']),
    codes: list(f.codes),
    examples: list(f.examples),
    names: list(f.names),
    downstream,
  };
}

/** Every proposal file under changes/, read through `read` (the working tree by default). */
export function proposals(
  read: (f: string) => string = (f) => readFileSync(join(ROOT, f), 'utf8'),
  files: readonly string[] = existsSync(join(ROOT, DIR))
    ? readdirSync(join(ROOT, DIR))
        .filter((f) => FILE.test(f))
        .map((f) => `${DIR}/${f}`)
    : [],
): Proposal[] {
  return files.map((f) => parseProposal(f, read(f)));
}

/**
 * The proposals on a git ref (the base of a diff): only an agreement made there counts. `run`
 * is `git` in another checkout, for a downstream repository reading its vendored compiler.
 */
export function proposalsAt(ref: string, run: (...args: string[]) => string = git): Proposal[] {
  let files: string[] = [];
  try {
    files = run('ls-tree', '--name-only', `${ref}:${DIR}`)
      .split('\n')
      .filter((f) => FILE.test(f))
      .map((f) => `${DIR}/${f}`);
  } catch {
    return [];
  }
  return proposals((f) => run('show', `${ref}:${f}`), files);
}

/** The file where a downstream repository records the proposals it has handled. */
export const HANDLED_FILE = 'compiler-changes.md';

/** The ids a downstream `compiler-changes.md` records: each list item that starts with one. */
export function handledIds(text: string): Set<string> {
  return new Set([...text.matchAll(/^[-*]\s+(\d{4})\b/gm)].map((m) => m[1]!));
}

/**
 * What a compiler at some commit owes a downstream repository: every proposal implemented there
 * that names the repository and that its `compiler-changes.md` does not record.
 */
export function owedDownstream(
  all: readonly Proposal[],
  repo: string,
  handled: ReadonlySet<string>,
): Proposal[] {
  return all.filter(
    (p) =>
      (p.status === 'implemented' || p.status === 'archived') &&
      p.downstream.some((d) => d.repo === repo) &&
      !handled.has(p.id),
  );
}

// ─── one id, one proposal ──────────────────────────────────────────────────────────────────

/** The proposal files a diff adds on the head side: an added file, or the new name of a rename. */
export function addedProposalFiles(diff: Pick<Diff, 'added' | 'renamed'>): string[] {
  return [...diff.added, ...diff.renamed.map(([, to]) => to)].filter(
    (f) => f.startsWith(`${DIR}/`) && FILE.test(f.slice(DIR.length + 1)),
  );
}

/**
 * What stops a pull request that adds a proposal under an id the base branch already gives to
 * another file. scripts/changes.test.ts holds the ids of one tree unique; this holds two trees apart:
 * two branches that each claim the next free number pass on their own, and the second to merge
 * would collide (0122, #1037 and #1044). `added` is each added file with its head-side text;
 * `onBase` is the proposals at the tip of the base branch, not at the merge base, since the
 * number was taken after the branch left it. Both the file-name number and the `id` count.
 */
export function idCollisions(
  added: readonly { readonly file: string; readonly text: string }[],
  onBase: readonly Proposal[],
): string[] {
  const problems: string[] = [];
  for (const { file, text } of added) {
    const ids = new Set([FILE.exec(file.slice(DIR.length + 1))?.[1] ?? '']);
    try {
      ids.add(parseProposal(file, text).id);
    } catch {
      // A malformed front matter is scripts/changes.test.ts's to report; the file name still counts.
    }
    for (const p of onBase) {
      if (p.file === file || !ids.has(p.id)) continue;
      problems.push(
        `${file} claims proposal id ${p.id}, which the base branch already gives to ${p.file}; ` +
          'renumber it to the next id free on the base branch and in the open pull requests.',
      );
    }
  }
  return problems;
}

// ─── why the compiler cannot do it ─────────────────────────────────────────────────────────

/** The heading of the section a proposal that adds to the language must fill. */
export const COMPILER_FIRST_HEADING = 'Why the compiler cannot do it';

/** The last proposal written before the section existed. Proposals up to it are historical
 *  records and are not rewritten; every later one is held to the section. */
export const COMPILER_FIRST_AFTER = '0130';

/** The text of a `## heading` section, without HTML comments, up to the next `## ` heading;
 *  null when the proposal has no such section. Fenced code is skipped when looking for headings. */
export function sectionBody(text: string, heading: string): string | null {
  const lines = text.split('\n');
  let fence = false;
  let start = -1;
  let stop = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) fence = !fence;
    if (fence || !/^## /.test(line)) continue;
    if (start >= 0) {
      stop = i;
      break;
    }
    if (line.slice(3).trim() === heading) start = i + 1;
  }
  if (start < 0) return null;
  return lines
    .slice(start, stop)
    .join('\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

/**
 * What stops a proposal that adds author-facing names without saying why the compiler cannot do
 * the work: a missing section, an empty one, or the template's prompt left in place (`prompt`,
 * the section's text in changes/TEMPLATE.md). Empty for a proposal numbered up to
 * COMPILER_FIRST_AFTER and for one that adds no name.
 */
export function compilerFirstProblems(p: Proposal, text: string, prompt = ''): string[] {
  if (p.id <= COMPILER_FIRST_AFTER || p.names.length === 0) return [];
  const body = sectionBody(text, COMPILER_FIRST_HEADING);
  const where = `${p.file} adds the author-facing name ${p.names.join(', ')}`;
  if (body === null)
    return [`${where} and has no \`## ${COMPILER_FIRST_HEADING}\` section (changes/TEMPLATE.md).`];
  if (body === '' || body === prompt.trim())
    return [
      `${where} and its \`## ${COMPILER_FIRST_HEADING}\` section is empty or still the ` +
        "template's prompt: say what the author must state that the compiler cannot decide, or " +
        'drop the proposal if the compiler can.',
    ];
  return [];
}

// ─── what a diff touches ───────────────────────────────────────────────────────────────────

export interface Touched {
  readonly rules: ReadonlySet<string>;
  readonly surface: ReadonlySet<number>;
  readonly exports: ReadonlySet<string>;
  readonly exportsRemoved: ReadonlySet<string>;
  readonly codes: ReadonlySet<string>;
  readonly examples: ReadonlySet<string>;
  /** Author-facing names the snapshot gains. */
  readonly names: ReadonlySet<string>;
  /** Author-facing names the snapshot loses: reported, never a criterion. */
  readonly namesRemoved: ReadonlySet<string>;
}

/** What two diffs both touch: the criteria of a merge, judged against each of its parents. */
export function intersectTouched(a: Touched, b: Touched): Touched {
  const both = <T>(x: ReadonlySet<T>, y: ReadonlySet<T>): Set<T> =>
    new Set([...x].filter((v) => y.has(v)));
  return {
    rules: both(a.rules, b.rules),
    surface: both(a.surface, b.surface),
    exports: both(a.exports, b.exports),
    exportsRemoved: both(a.exportsRemoved, b.exportsRemoved),
    codes: both(a.codes, b.codes),
    examples: both(a.examples, b.examples),
    names: both(a.names, b.names),
    namesRemoved: both(a.namesRemoved, b.namesRemoved),
  };
}

/** Whether a diff meets none of the criteria. A removed author-facing name is not one. */
export const nothingTouched = (t: Touched): boolean =>
  t.rules.size +
    t.surface.size +
    t.exports.size +
    t.exportsRemoved.size +
    t.codes.size +
    t.examples.size +
    t.names.size ===
  0;

/** The snapshot of every author-facing name, baked by src/author-names.test.ts. */
export const NAMES_FILE = 'src/__api__/author-names.md';

/** The names a snapshot of NAMES_FILE lists: every line inside its fenced blocks. */
export function authorNames(text: string): Set<string> {
  const out = new Set<string>();
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^```/.test(line)) fence = !fence;
    else if (fence && line.trim() !== '') out.add(line.trim());
  }
  return out;
}

/** Numbered `## N.` sections of a document containing any of the given lines. */
export function sectionsAt(text: string, lines: ReadonlySet<number> | undefined): Set<number> {
  const out = new Set<number>();
  if (!lines?.size) return out;
  let current: number | null = null;
  let fence = false;
  text.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) fence = !fence;
    const h = fence ? null : /^## (\d+)\. /.exec(line);
    if (h) current = Number(h[1]);
    else if (!fence && /^## /.test(line)) current = null;
    // A blank line is no change to the section it falls in: the one a new section's heading
    // needs before it would otherwise charge the section above with the addition.
    if (current !== null && lines.has(i + 1) && line.trim() !== '') out.add(current);
  });
  return out;
}

/** Diagnostic codes by name, from both registries: `NAME` → `TS8006` / `SD0013`. */
export function codeTable(tsCodes: string, sdCodes: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of tsCodes.matchAll(/^\s*([A-Z][A-Z0-9_]*):\s*'(TS8\d{3})'/gm))
    out.set(m[1]!, m[2]!);
  for (const m of sdCodes.matchAll(/^\s*(SD\d{4}):\s*\{/gm)) out.set(m[1]!, m[1]!);
  return out;
}

const DESIGN = 'docs/language-design.md';
const SURFACE_DOC = 'docs/use-typeshade-surface.md';
const API = 'src/__api__/surface.md';
const TS_CODES = 'src/compiler/ts/codes.ts';
const SD_CODES = 'src/core/diagnostics/codes.ts';

export function touchedBy(diff: Diff): Touched {
  const rulesOf = (t: string): Set<string> =>
    new Set([...t.matchAll(/^\*\*Rule (\d+\.\d+)\.\*\*/gm)].map((m) => m[1]!));
  const baseDesign = atBase(diff, DESIGN);
  const headDesign = atHead(diff, DESIGN);
  const rules = new Set<string>([
    ...changedRules(headDesign, diff.touched.get(DESIGN) ?? new Set()),
    ...changedRules(baseDesign, diff.removedAt.get(DESIGN) ?? new Set()),
  ]);
  const before = rulesOf(baseDesign);
  const after = rulesOf(headDesign);
  for (const r of before) if (!after.has(r)) rules.add(r);
  for (const r of after) if (!before.has(r)) rules.add(r);

  const surfaceSections = new Set<number>([
    ...sectionsAt(atHead(diff, SURFACE_DOC), diff.touched.get(SURFACE_DOC)),
    ...sectionsAt(atBase(diff, SURFACE_DOC), diff.removedAt.get(SURFACE_DOC)),
  ]);

  const beforeApi = atBase(diff, API);
  const afterApi = atHead(diff, API);
  const apiBefore = surface(beforeApi);
  const apiAfter = surface(afterApi);
  const bySubpath = (text: string): Map<string, Set<string>> => {
    const paths = new Map<string, Set<string>>();
    for (const section of text.split(/^## /m)) {
      const heading = /^`([^`]+)`/.exec(section);
      if (heading) paths.set(heading[1]!, surface(section).names);
    }
    return paths;
  };
  const beforePaths = bySubpath(beforeApi);
  const afterPaths = bySubpath(afterApi);
  // Compare import locations first, then use names for the existing proposal schema.
  const missingExports = (
    before: Map<string, Set<string>>,
    after: Map<string, Set<string>>,
  ): Set<string> =>
    new Set(
      [...before].flatMap(([path, names]) =>
        [...names].filter((name) => !after.get(path)?.has(name)),
      ),
    );
  const exportsRemoved = missingExports(beforePaths, afterPaths);
  const exports = missingExports(afterPaths, beforePaths);
  for (const { name } of reshapedExports(apiBefore, apiAfter)) exports.add(name);

  const codesBefore = codeTable(atBase(diff, TS_CODES), atBase(diff, SD_CODES));
  const codesAfter = codeTable(atHead(diff, TS_CODES), atHead(diff, SD_CODES));
  const codes = new Set<string>();
  for (const [name, code] of codesBefore) if (codesAfter.get(name) !== code) codes.add(code);
  for (const [name, code] of codesAfter) if (codesBefore.get(name) !== code) codes.add(code);

  // Match the corpus: a top-level shader, or the namesake shader of a host, learning-path or
  // gallery directory (change 0145).
  const exampleId = (file: string): string | undefined =>
    /^examples\/([\w-]+)\.shade\.ts$/.exec(file)?.[1] ??
    /^examples\/(?:hosts|path|gallery)\/([\w-]+)\/\1\.shade\.ts$/.exec(file)?.[1];
  const examples = new Set<string>();
  const addExample = (file: string): void => {
    const id = exampleId(file);
    if (id !== undefined) examples.add(id);
  };
  for (const file of [...diff.added, ...diff.deleted]) addExample(file);
  for (const [oldPath, newPath] of diff.renamed) {
    if (exampleId(oldPath) === exampleId(newPath)) continue;
    addExample(oldPath);
    addExample(newPath);
  }

  // A side without the snapshot (before it was introduced, or deleted, which its test refuses)
  // is no change of names: introducing the baseline adds no name to the language.
  const namesBase = atBase(diff, NAMES_FILE);
  const namesHead = atHead(diff, NAMES_FILE);
  const names = new Set<string>();
  const namesRemoved = new Set<string>();
  if (namesBase !== '' && namesHead !== '') {
    const before = authorNames(namesBase);
    const after = authorNames(namesHead);
    for (const n of after) if (!before.has(n)) names.add(n);
    for (const n of before) if (!after.has(n)) namesRemoved.add(n);
  }

  return {
    rules,
    surface: surfaceSections,
    exports,
    exportsRemoved,
    codes,
    examples,
    names,
    namesRemoved,
  };
}

// ─── the check ─────────────────────────────────────────────────────────────────────────────

export interface Verdict {
  /** What stops the change. Empty when it may go ahead. */
  readonly problems: readonly string[];
  /** Declared by the proposal and not in this diff: still to do, in a later pull request. */
  readonly pending: readonly string[];
  readonly proposal: Proposal | null;
}

/** `Change: 0012` lines, and `Change: none, reason`. */
export function changeLines(messages: string): { ids: string[]; none: string | null } {
  const ids = [...messages.matchAll(/^Change:\s*(\d{1,4})\s*$/gm)].map((m) =>
    m[1]!.padStart(4, '0'),
  );
  const none = /^Change:\s*none[,:]?\s+(\S.*)$/m.exec(messages)?.[1] ?? null;
  return { ids: [...new Set(ids)], none };
}

export function judge(touched: Touched, messages: string, agreed: readonly Proposal[]): Verdict {
  if (nothingTouched(touched)) return { problems: [], pending: [], proposal: null };
  const { ids, none } = changeLines(messages);
  const what = describe(touched);
  // An added author-facing name is the one criterion `Change: none` cannot waive: the language
  // grows only by a proposal that says why the name is needed (changes/README.md).
  const unwaivable =
    touched.names.size > 0
      ? [
          'An added author-facing name needs an accepted proposal that lists it under `names:`; ' +
            `\`Change: none\` does not cover ${[...touched.names].map((n) => `\`${n}\``).join(', ')}.`,
        ]
      : [];
  if (!ids.length) {
    if (none) return { problems: unwaivable, pending: [], proposal: null };
    return {
      problems: [
        `This change needs a proposal (changes/README.md): it touches ${what}. Name an accepted one ` +
          'with a `Change: NNNN` line in the commit message, or say why none is needed with ' +
          '`Change: none, <reason>`.',
      ],
      pending: [],
      proposal: null,
    };
  }
  const problems: string[] = [];
  const found = ids.map((id) => agreed.find((p) => p.id === id));
  ids.forEach((id, i) => {
    const p = found[i];
    if (!p)
      problems.push(
        `Change: ${id} names no proposal on the base branch; agree changes/${id}-*.md first.`,
      );
    else if (p.status !== 'accepted' && p.status !== 'implemented')
      problems.push(`Change: ${id} is ${p.status}; only an accepted proposal may be implemented.`);
  });
  const live = found.filter(
    (p): p is Proposal => !!p && (p.status === 'accepted' || p.status === 'implemented'),
  );
  const declared = (pick: (p: Proposal) => readonly (string | number)[]) =>
    new Set(live.flatMap((p) => pick(p).map(String)));
  // [kind, what the diff touches, what the proposal allows, what the proposal still owes]. A
  // removed export also shows as a reshaped one while its declaration shrinks, so `exports`
  // allows both lists but owes only its own: the removal is owed once, as a removed export.
  const checks: [string, ReadonlySet<string | number>, Set<string>, Set<string>][] = [
    ['rule', touched.rules, declared((p) => p.rules), declared((p) => p.rules)],
    ['surface section', touched.surface, declared((p) => p.surface), declared((p) => p.surface)],
    [
      'export',
      touched.exports,
      declared((p) => [...p.exports, ...p.exportsRemoved]),
      declared((p) => p.exports),
    ],
    [
      'removed export',
      touched.exportsRemoved,
      declared((p) => p.exportsRemoved),
      declared((p) => p.exportsRemoved),
    ],
    ['diagnostic code', touched.codes, declared((p) => p.codes), declared((p) => p.codes)],
    ['example', touched.examples, declared((p) => p.examples), declared((p) => p.examples)],
    ['author-facing name', touched.names, declared((p) => p.names), declared((p) => p.names)],
  ];
  const pending: string[] = [];
  if (live.length) {
    for (const [kind, actual, decl, owed] of checks) {
      for (const a of actual) {
        if (!decl.has(String(a)))
          problems.push(
            `${kind} ${fmt(kind, a)} is changed here but not declared by Change: ${ids.join(', ')}; add it to the proposal or leave it out of this change.`,
          );
      }
      for (const d of owed) {
        if (![...actual].map(String).includes(d)) pending.push(`${kind} ${fmt(kind, d)}`);
      }
    }
  }
  return { problems, pending, proposal: live[0] ?? null };
}

const fmt = (kind: string, v: string | number): string =>
  kind === 'rule' ? `Rule ${v}` : kind === 'surface section' ? `surface §${v}` : `\`${v}\``;

export function describe(t: Touched): string {
  const parts: string[] = [];
  if (t.rules.size) parts.push([...t.rules].map((r) => `Rule ${r}`).join(', '));
  if (t.surface.size) parts.push([...t.surface].map((s) => `surface §${s}`).join(', '));
  if (t.exportsRemoved.size) parts.push(`removed export ${[...t.exportsRemoved].join(', ')}`);
  if (t.exports.size) parts.push(`export ${[...t.exports].join(', ')}`);
  if (t.codes.size) parts.push(`code ${[...t.codes].join(', ')}`);
  if (t.examples.size) parts.push(`example ${[...t.examples].join(', ')}`);
  if (t.names.size) parts.push(`author-facing name ${[...t.names].join(', ')}`);
  return parts.join('; ');
}

/** The whole check over a diff, for the hook and CI. */
export function checkChange(diff: Diff, messages: string): Verdict {
  return judge(touchedBy(diff), messages, proposalsAt(diff.base));
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const staged = args.includes('--staged');
  const baseAt = args.indexOf('--base');
  let base = 'HEAD';
  let messages = '';
  // The tip of the base branch, where a proposal id another pull request took after this branch
  // left the merge base is found.
  const baseTip = baseAt >= 0 ? args[baseAt + 1]! : 'origin/main';
  if (baseAt >= 0) {
    base = git('merge-base', args[baseAt + 1]!, 'HEAD').trim();
    messages = git('log', '--format=%B', `${base}..HEAD`);
  } else if (!staged) {
    base = git('merge-base', 'origin/main', 'HEAD').trim();
    messages = git('log', '--format=%B', `${base}..HEAD`);
  }
  // CI passes the pull request's description too, where the template asks for the Change line.
  messages += `\n${process.env.PR_BODY ?? ''}`;
  const diff = readDiff(base, staged);
  const touched = touchedBy(diff);
  const verdict = judge(touched, messages, proposalsAt(base));
  const collisions = idCollisions(
    addedProposalFiles(diff).map((file) => ({ file, text: atHead(diff, file) })),
    proposalsAt(baseTip),
  );
  if (nothingTouched(touched))
    console.log(
      'This change touches no rule, export or downstream-visible surface: no proposal needed.',
    );
  else console.log(`This change touches ${describe(touched)}.`);
  if (touched.namesRemoved.size)
    console.log(
      `It removes the author-facing name ${[...touched.namesRemoved].join(', ')} ` +
        '(no proposal needed; a reviewer reads the removal in src/__api__/author-names.md).',
    );
  for (const p of [...verdict.problems, ...collisions]) console.log(`  ✗ ${p}`);
  if (verdict.pending.length)
    console.log(`  still to do under the proposal: ${verdict.pending.join('; ')}`);
  process.exit(verdict.problems.length + collisions.length ? 1 : 0);
}
