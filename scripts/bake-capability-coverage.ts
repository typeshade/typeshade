// ═══ The capability coverage table: validated, rendered and baked ═══
//
// WHAT IT IS. `docs/capability-coverage.md` is the coverage table of proposal 0059: every capability
// of WebGPU and of WebGL2 with exactly one status per target (Rules 11.14 to 11.18 of
// docs/language-design.md). Its rows are the typed data of `src/core/coverage/`. This script holds
// those rows to the sources they classify (scripts/capability-sources.ts), to the rules document,
// to the proposals and to the code that the rules name. It then writes the table, and the counts
// and the WebGL2-only list that Appendix C of docs/language-design.md holds between its markers.
//
// WHY IT EXISTS. A row goes stale in four ways: (1) a source gains a member that no row covers (a
// version bump); (2) a row names a member that no source has; (3) a row names a test, a proposal,
// a hatch or a line that is no longer there; (4) a rule or a hatch of Rule 11.17 changes its text.
// `validate()` runs every check of `CHECKS`, and together they cover the four ways. Each message names
// its row, and a message about one cell also names the target.
//
// THE CHECKS. One exported function per check, so a test can run a doctored input through the same
// code. In order: `checkCoverage` (every source key has one row), `checkStray` (no row names a key
// that no source has), `checkHatchList` (ESCAPE_HATCHES is the list of Rule 11.17), `checkTyped`
// (a typed cell names a test that exists: a test file, a file a gate runs, or a journey), `checkRefused`
// (a refused cell names a `Rule N.M` that the rules document defines, and a portable spelling),
// `checkPlanned` (a planned cell names a proposal in changes/ whose status is draft or accepted),
// `checkRaw` (a raw cell names a hatch), `checkGap` (a gap cell names a group and a positive issue),
// `checkNa` (an n/a cell gives a reason), `checkWebGl2Only` (Rule 11.16), `checkHatchDocs` (each
// hatch is documented in its declaration's JSDoc), `checkSubGaps` (a sub-gap names a group and a
// positive issue) and `checkEvidence` (the evidence follows its grammar: every segment names a file of
// the tree, every line it cites is in range, and no evidence names an issue).
//
// THE CONTEXT. `loadContext()` reads what the checks compare the rows with: the rule numbers and the
// Rule 11.17 text, the status of each proposal, the files the `gate:*` scripts run, the rows of
// TYPESHADE_EXTENSIONS, the §10 capabilities and the JSDoc of the escape hatches. Each is read from
// its one source, never copied into this file.
//
// TO REGENERATE (from the package root):
//
//   bun run bake:capability-coverage                  writes docs/capability-coverage.md and Appendix C
//   bun run bake:capability-coverage --check   writes nothing; exits 1 and names each file that would change
//
// The script writes even when `validate()` finds defects: the coverage test is the gate, and it fails
// on the same defects. The script prints the number of defects for each check.
//
// WHAT TO CHECK AFTER A BAKE. Read the counts table and the gap register. A status that moved, a row
// that appeared or a row that vanished is a change of the table: read it as one (Rule 11.4 and Rule
// 11.15), and name the row and the reason in the pull request.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { formatAs } from './format-text.js';
import {
  COVERAGE_ROWS,
  ESCAPE_HATCHES,
  GAP_GROUPS,
  type Cell,
  type Door,
  type GapGroup,
  type Row,
  type Status,
  type SubGap,
  type TableId,
} from '../src/core/coverage/index.js';
import { ALL_CAPABILITIES } from '../src/core/ir/nodes.js';
import { ANCHOR_MARK, parseAnchors } from './symbol-anchors/grammar.js';
import { AnchorResolver } from './symbol-anchors/resolve.js';
import { onThisPlatform, PINNED, readSources, type SourceMember } from './capability-sources.js';
import { ROOT, definedRules } from './doc-refs.js';

/** The generated document, repository-relative. */
export const DOC = 'docs/capability-coverage.md';
/** The rules document, which holds the counts between the markers of Appendix C. */
export const DESIGN = 'docs/language-design.md';
const SURFACE_NAMES = 'src/core/spec-conformance/surface-names.test.ts';
const PACKAGE = 'package.json';
/** The files that declare the escape hatches of Rule 11.17. */
export const HATCH_FILES = [
  'src/runtime/runtime.ts',
  'src/runtime/resources.ts',
  'src/runtime/program.ts',
  'src/runtime/device/types.ts',
] as const;

const BEGIN = '<!-- capability-coverage:begin';
const END = '<!-- capability-coverage:end -->';
const RULE_1117 = '**Rule 11.17.**';
/** The words a JSDoc block carries when it documents an escape hatch (Rule 11.17, second sentence). */
export const HATCH_MARK = 'Escape hatch (Rule 11.17)';
/** The line of the generated document that keeps the doc-refs reader off it. */
const SKIP_LINE =
  '<!-- doc-refs: skip-file — generated by scripts/bake-capability-coverage.ts; the coverage test checks every citation -->';
/** The extension table is read as text, so a floor says it was read at all. */
const EXTENSION_FLOOR = 50;

const TABLES: readonly TableId[] = ['A', 'B', 'C', 'D'];
const TABLE_TITLES: Readonly<Record<TableId, string>> = {
  A: 'WebGPU host API',
  B: 'WGSL',
  C: 'GLSL ES 3.00',
  D: 'WebGL2 host API',
};
const STATUSES: readonly Status[] = ['typed', 'raw', 'refused', 'planned', 'gap', 'n/a'];
const TARGETS = [
  { key: 'webgpu', label: 'WebGPU' },
  { key: 'webgl2', label: 'WebGL2' },
] as const;
type Target = (typeof TARGETS)[number];
const WEBGL2: Target = TARGETS[1];
type Pinned = typeof PINNED;

export interface Context {
  /** The repository the files are read from. */
  readonly root: string;
  /** The `N.M` numbers of the `**Rule N.M.**` paragraphs of docs/language-design.md. */
  readonly definedRules: ReadonlySet<string>;
  /** The paragraph of Rule 11.17, as the rules document writes it. */
  readonly rule1117: string;
  /** The `status:` of each proposal file in `changes/`, by its four-digit id. */
  readonly proposals: ReadonlyMap<string, string>;
  /** The files the `gate:*` scripts of package.json run. */
  readonly gateFiles: ReadonlySet<string>;
  /** The names of the rows of TYPESHADE_EXTENSIONS (src/core/spec-conformance/surface-names.test.ts). */
  readonly extensionRows: ReadonlySet<string>;
  /** The §10 capabilities: `ALL_CAPABILITIES` of src/core/ir/nodes.ts. */
  readonly capabilities: ReadonlySet<string>;
  /** Each hatch of ESCAPE_HATCHES, and whether a declaration's JSDoc documents it as one. */
  readonly hatchDocs: ReadonlyMap<string, boolean>;
}

export interface Check {
  readonly name: string;
  readonly run: (rows: readonly Row[], sources: readonly SourceMember[], ctx: Context) => string[];
}

// ─── reading the context ──────────────────────────────────────────────────────────────────────

function read(root: string, file: string): string {
  return readFileSync(join(root, file), 'utf8');
}

/** The text of a file, or the empty string when the file does not exist yet (a first bake). */
function readIfExists(root: string, file: string): string {
  return existsSync(join(root, file)) ? read(root, file) : '';
}

/** The text of one paragraph: from `start` to the next blank line, on one line. */
function paragraphOf(text: string, start: string): string {
  const at = text.indexOf(start);
  if (at < 0) throw new Error(`docs/language-design.md has no "${start}" paragraph`);
  const end = text.indexOf('\n\n', at);
  return text
    .slice(at, end < 0 ? undefined : end)
    .replace(/\s+/g, ' ')
    .trim();
}

/** The hatches Rule 11.17 lists: the backticked names between "exactly these:" and "Each is documented". */
export function ruleHatches(ruleText: string): string[] {
  const from = ruleText.indexOf('exactly these:');
  const to = ruleText.indexOf('Each is documented');
  if (from < 0 || to < from) {
    throw new Error('Rule 11.17 does not list its escape hatches in the form the bake reads');
  }
  return [...ruleText.slice(from, to).matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
}

/** The names of the rows of TYPESHADE_EXTENSIONS, read from the test file as data: the table
 *  lives in that test, and the test is its one authority. */
export function extensionRowNames(testText: string): Set<string> {
  const start = testText.indexOf('const TYPESHADE_EXTENSIONS');
  const end = start < 0 ? -1 : testText.indexOf('\n];', start);
  if (start < 0 || end < 0) throw new Error(`${SURFACE_NAMES} has no TYPESHADE_EXTENSIONS array`);
  const names = [...testText.slice(start, end).matchAll(/\bname:\s*'([^']+)'/g)].map((m) => m[1]!);
  if (names.length < EXTENSION_FLOOR) {
    throw new Error(
      `${SURFACE_NAMES}: ${names.length} extension rows read, at least ${EXTENSION_FLOOR} expected`,
    );
  }
  return new Set(names);
}

/** The files that the `gate:*` scripts run, taken from their command strings. */
export function gateFilesOf(pkg: {
  readonly scripts?: Readonly<Record<string, string>>;
}): Set<string> {
  const files = new Set<string>();
  for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
    if (!name.startsWith('gate:')) continue;
    for (const token of command.split(/\s+/)) {
      if (/\.(?:ts|tsx|mjs|js)$/.test(token)) files.add(token.replace(/^\.\//, ''));
    }
  }
  if (files.size === 0) throw new Error('package.json has no gate:* script that runs a file');
  return files;
}

/** The `status:` of each proposal in `changes/`, read from its front matter. */
export function proposalStatuses(root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const name of readdirSync(join(root, 'changes'))) {
    const id = /^(\d{4})-.+\.md$/.exec(name)?.[1];
    if (!id) continue;
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(read(root, `changes/${name}`))?.[1] ?? '';
    const status = /^status:\s*['"]?([a-z-]+)/m.exec(front)?.[1];
    if (!status) throw new Error(`changes/${name} has no status in its front matter`);
    out.set(id, status);
  }
  if (out.size === 0) throw new Error('changes/ holds no proposal');
  return out;
}

/** A JSDoc block as one line, its `*` gutter removed. */
function blockText(block: string): string {
  return block
    .replace(/^\/\*\*|\*\/$/g, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\*?\s?/, ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface HatchSite {
  /** The interface or class that declares the member, when the block sits in one. */
  readonly owner: string | undefined;
  /** The JSDoc of that interface or class, as one line. */
  readonly ownerDoc: string;
  /** The member the block documents, when the block precedes a member. */
  readonly member: string | undefined;
  /** The block, as one line. */
  readonly doc: string;
}

const DECLARATION =
  /^(?:export )?(?:declare )?(?:interface|class|type|function|const|let|var) (\w+)/gm;
const MEMBER = /^\s*(?:readonly\s+)?(\w+)\??\s*[:(<]/;

/** Every JSDoc block of one file that carries the Rule 11.17 sentence, with what it documents. */
export function hatchSites(text: string): HatchSite[] {
  const decls = [...text.matchAll(DECLARATION)];
  const sites: HatchSite[] = [];
  for (const block of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    const doc = blockText(block[0]);
    if (!doc.includes(HATCH_MARK)) continue;
    const at = block.index ?? 0;
    let decl: RegExpMatchArray | undefined;
    for (const d of decls) if ((d.index ?? 0) < at) decl = d;
    const before = decl ? text.slice(0, decl.index ?? 0).trimEnd() : '';
    const ownerDoc = before.endsWith('*/')
      ? blockText(before.slice(before.lastIndexOf('/**')))
      : '';
    sites.push({
      owner: decl?.[1],
      ownerDoc,
      member: MEMBER.exec(text.slice(at + block[0].length))?.[1],
      doc,
    });
  }
  return sites;
}

/** Whether one hatch of ESCAPE_HATCHES is documented: `Owner.member` by a member of that owner,
 *  `createRuntime({ device })` by the option `device` of an interface the createRuntime docs name,
 *  and a host object (`GPUBuffer`) by any such sentence that names it. */
export function hatchDocumented(hatch: string, sites: readonly HatchSite[]): boolean {
  const dotted = /^(\w+)\.(\w+)/.exec(hatch);
  if (dotted) {
    const [, owner, member] = dotted;
    return sites.some((s) => s.member === member && s.owner === owner);
  }
  const option = /^(\w+)\(\{ (\w+) \}\)$/.exec(hatch);
  if (option) {
    const [, fn, member] = option;
    return sites.some((s) => s.member === member && s.ownerDoc.includes(fn!));
  }
  const name = new RegExp(`\\b${hatch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  return sites.some((s) => name.test(s.doc));
}

/** Each hatch of ESCAPE_HATCHES, documented or not, given the texts of the files that declare them. */
export function hatchDocumentsOf(texts: readonly string[]): Map<string, boolean> {
  const sites = texts.flatMap((text) => hatchSites(text));
  if (sites.length === 0)
    throw new Error(`no escape hatch is documented in ${HATCH_FILES.join(', ')}`);
  return new Map(ESCAPE_HATCHES.map((h) => [h, hatchDocumented(h, sites)]));
}

function hatchDocumentation(root: string): Map<string, boolean> {
  return hatchDocumentsOf(HATCH_FILES.map((file) => read(root, file)));
}

/** Everything the checks compare the rows with, read from its one source. */
export function loadContext(root: string = ROOT): Context {
  return {
    root,
    definedRules: definedRules(root),
    rule1117: paragraphOf(read(root, DESIGN), RULE_1117),
    proposals: proposalStatuses(root),
    gateFiles: gateFilesOf(JSON.parse(read(root, PACKAGE)) as { scripts?: Record<string, string> }),
    extensionRows: extensionRowNames(read(root, SURFACE_NAMES)),
    capabilities: new Set(ALL_CAPABILITIES),
    hatchDocs: hatchDocumentation(root),
  };
}

// ─── the checks ───────────────────────────────────────────────────────────────────────────────

/** The label of a target in the messages: the `label` of TARGETS. */
export type TargetLabel = Target['label'];

/** A row as the messages name it: its name and its first source key. The test reads the messages
 *  through these builders, so a change of wording is one change, and a filter that finds nothing
 *  is caught by the test's positive control. */
export const rowLabel = (row: Row): string => `"${row.name}" (${row.covers[0] ?? 'no key'})`;
/** One cell of a row as the messages name it: the target, then the row. */
export const cellLabel = (row: Row, target: TargetLabel): string =>
  `${target} cell of ${rowLabel(row)}`;
/** The evidence of a row as the messages name it. */
export const evidenceLabel = (row: Row): string => `evidence of ${rowLabel(row)}`;

/** Names a row and its target: the cell's label. */
const where = (row: Row, target: Target): string => cellLabel(row, target.label);

/** Rule 11.14: every source key is covered by exactly one row. */
export function checkCoverage(rows: readonly Row[], sources: readonly SourceMember[]): string[] {
  const owners = new Map<string, Row[]>();
  for (const row of rows) {
    for (const key of row.covers) owners.set(key, [...(owners.get(key) ?? []), row]);
  }
  const out: string[] = [];
  for (const source of sources) {
    const covering = owners.get(source.key) ?? [];
    if (covering.length === 0) {
      out.push(`source key ${source.key} (${source.location}) has no row (Rule 11.14)`);
    } else if (covering.length > 1) {
      const names = covering.map((r) => rowLabel(r)).join(', ');
      out.push(
        `source key ${source.key} is covered by ${covering.length} rows: ${names} (Rule 11.14)`,
      );
    }
  }
  return out;
}

/** Rule 11.15: no row covers a key that no source has, and no row covers nothing. */
export function checkStray(rows: readonly Row[], sources: readonly SourceMember[]): string[] {
  const keys = new Set(sources.map((s) => s.key));
  const out: string[] = [];
  for (const row of rows) {
    if (row.covers.length === 0) out.push(`row ${rowLabel(row)} covers no key (Rule 11.15)`);
    for (const key of row.covers) {
      if (!keys.has(key))
        out.push(`row ${rowLabel(row)} covers ${key}, which no source has (Rule 11.15)`);
    }
  }
  return out;
}

/** Rule 11.17: ESCAPE_HATCHES is the list the rule names, in its order. */
export function checkHatchList(ctx: Context): string[] {
  const listed = ruleHatches(ctx.rule1117);
  const same =
    listed.length === ESCAPE_HATCHES.length && listed.every((h, i) => h === ESCAPE_HATCHES[i]);
  return same
    ? []
    : [
        `ESCAPE_HATCHES (${ESCAPE_HATCHES.join(', ')}) differs from the names Rule 11.17 lists (${listed.join(', ')}) (Rule 11.17)`,
      ];
}

/** Why a path cannot name a file of the repository, or undefined when it may: an absolute path (a
 *  Windows drive included) and a path with a `..` segment are refused. Every path the table cites
 *  is repository-relative, so the test files and the evidence both use this. */
export function pathDefect(path: string): string | undefined {
  if (isAbsolute(path) || /^[A-Za-z]:[\\/]/.test(path)) return 'is an absolute path';
  if (path.split('/').includes('..')) return "leaves the repository through '..'";
  return undefined;
}

/** Why a test path is not a test (Rule 11.18), or undefined when it is one. A test is a `*.test.ts`
 *  file, a file a `gate:*` script runs, or a journey: the directory `journeys/<name>` itself, or a file
 *  under it, where `<name>` does not start with `_`. `journeys/README.md` and the `journeys/_*`
 *  harnesses are not journeys. Any other directory is not a test, and `pathDefect` refuses an absolute
 *  path or a path with a `..` segment. */
export function testDefect(path: string, ctx: Context): string | undefined {
  const refused = pathDefect(path);
  if (refused !== undefined) return refused;
  const full = join(ctx.root, path);
  if (!existsSync(full)) return 'does not exist';
  const directory = statSync(full).isDirectory();
  const journey = /^journeys\/([^/]+)(\/.*)?$/.exec(path);
  if (journey && !journey[1]!.startsWith('_')) {
    const inside = journey[2] !== undefined;
    if (inside ? !directory : directory) return undefined;
  }
  if (directory) return 'is a directory, not a test';
  if (path.endsWith('.test.ts') || ctx.gateFiles.has(path)) return undefined;
  return 'is not a test';
}

/** A typed cell names a test that exists and is a test (Rule 11.18), see `testDefect`. */
export function checkTyped(rows: readonly Row[], ctx: Context): string[] {
  const out: string[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const cell = row[target.key];
      if (cell.status !== 'typed') continue;
      if (!cell.test) {
        out.push(`${where(row, target)} names no test (Rule 11.18)`);
        continue;
      }
      const defect = testDefect(cell.test, ctx);
      if (defect !== undefined) {
        out.push(`${where(row, target)} names ${cell.test}, which ${defect} (Rule 11.18)`);
      }
    }
  }
  return out;
}

/** A refused cell names a rule of the form `Rule N.M` that docs/language-design.md defines, and a
 *  portable spelling. A rule text that holds a defined number but is not that form is a defect. */
export function checkRefused(rows: readonly Row[], ctx: Context): string[] {
  const out: string[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const cell = row[target.key];
      if (cell.status !== 'refused') continue;
      const rule = /^Rule (\d+\.\d+)$/.exec(cell.rule)?.[1];
      if (rule === undefined) {
        out.push(
          `${where(row, target)} names "${cell.rule}", which is not of the form "Rule N.M" (Rule 11.18)`,
        );
      } else if (!ctx.definedRules.has(rule)) {
        out.push(
          `${where(row, target)} names ${cell.rule}, which docs/language-design.md does not define (Rule 11.18)`,
        );
      }
      if (!cell.portable.trim())
        out.push(`${where(row, target)} gives no portable spelling (Rule 11.18)`);
    }
  }
  return out;
}

/** The statuses of a proposal that a planned cell may name: an open one or an accepted one (proposal
 *  0059, the statuses table: "a proposal in changes/ with status: draft or accepted names it"). */
const PLANNED_STATUSES: readonly string[] = ['draft', 'accepted'];

/** A planned cell names a four-digit id of a proposal in `changes/` whose status is draft or accepted.
 *  A missing file, and every other status (implemented, archived, withdrawn), is a defect. */
export function checkPlanned(rows: readonly Row[], ctx: Context): string[] {
  const out: string[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const cell = row[target.key];
      if (cell.status !== 'planned') continue;
      if (!/^\d{4}$/.test(cell.proposal)) {
        out.push(
          `${where(row, target)} names proposal ${cell.proposal}, which is not a four-digit id (Rule 11.18)`,
        );
        continue;
      }
      const status = ctx.proposals.get(cell.proposal);
      if (status === undefined) {
        out.push(
          `${where(row, target)} names proposal ${cell.proposal}, which has no file in changes/ (Rule 11.18)`,
        );
      } else if (!PLANNED_STATUSES.includes(status)) {
        out.push(
          `${where(row, target)} names proposal ${cell.proposal}, which is ${status}; a planned cell names a draft or accepted proposal (Rule 11.18)`,
        );
      }
    }
  }
  return out;
}

/** A raw cell names one hatch of ESCAPE_HATCHES. */
export function checkRaw(rows: readonly Row[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const cell = row[target.key];
      if (cell.status === 'raw' && !(ESCAPE_HATCHES as readonly string[]).includes(cell.hatch)) {
        out.push(
          `${where(row, target)} names hatch ${cell.hatch}, which Rule 11.17 does not list (Rule 11.17)`,
        );
      }
    }
  }
  return out;
}

const isPositiveInteger = (n: unknown): boolean => Number.isInteger(n) && (n as number) > 0;
const isGroup = (group: number): boolean => Object.keys(GAP_GROUPS).includes(String(group));

/** A gap cell names a group of GAP_GROUPS, a note and, when it has one, a positive issue. */
export function checkGap(rows: readonly Row[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const cell = row[target.key];
      if (cell.status !== 'gap') continue;
      if (!isGroup(cell.group))
        out.push(
          `${where(row, target)} names gap group ${cell.group}, which GAP_GROUPS does not define`,
        );
      if (!cell.note.trim()) out.push(`${where(row, target)} is a gap with no note (Rule 11.18)`);
      if (cell.issue !== undefined && !isPositiveInteger(cell.issue)) {
        out.push(
          `${where(row, target)} names issue ${cell.issue}, which is not a positive integer`,
        );
      }
    }
  }
  return out;
}

/** An n/a cell gives its reason. */
export function checkNa(rows: readonly Row[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const cell = row[target.key];
      if (cell.status === 'n/a' && !cell.reason.trim())
        out.push(`${where(row, target)} is n/a with no reason (Rule 11.18)`);
    }
  }
  return out;
}

/** Rule 11.16: a WebGL2-only row is typed on WebGL2 only behind a door that exists, and is n/a on
 *  WebGL2 only with a rule number in its reason. */
export function checkWebGl2Only(rows: readonly Row[], ctx: Context): string[] {
  const out: string[] = [];
  for (const row of rows) {
    const door: Door | undefined = row.webgl2Only;
    if (!door) continue;
    const cell = row.webgl2;
    const target = WEBGL2;
    if (cell.status === 'typed') {
      if (door.door === '§9.3' && !ctx.extensionRows.has(door.row)) {
        out.push(
          `${where(row, target)} is typed behind §9.3 row "${door.row}", which TYPESHADE_EXTENSIONS does not hold (Rule 11.16)`,
        );
      } else if (door.door === '§10' && !ctx.capabilities.has(door.capability)) {
        out.push(
          `${where(row, target)} is typed behind §10 capability ${door.capability}, which the capability table does not hold (Rule 11.16)`,
        );
      } else if (door.door === 'none') {
        out.push(`${where(row, target)} is typed with no door (Rule 11.16)`);
      }
    }
    if (cell.status === 'n/a') {
      const rules = [...cell.reason.matchAll(/Rule (\d+\.\d+)/g)].map((m) => m[1]!);
      if (!rules.some((r) => ctx.definedRules.has(r))) {
        out.push(`${where(row, target)} is n/a with no rule number in its reason (Rule 11.16)`);
      }
    }
  }
  return out;
}

/** Rule 11.17, second sentence: each hatch is documented in its declaration's JSDoc. */
export function checkHatchDocs(ctx: Context): string[] {
  return ESCAPE_HATCHES.filter((h) => ctx.hatchDocs.get(h) !== true).map(
    (h) =>
      `escape hatch ${h} has no declaration whose JSDoc says "${HATCH_MARK}" in ${HATCH_FILES.join(', ')} (Rule 11.17)`,
  );
}

/** The sub-gap of a typed, raw or planned cell. */
function subGapOf(cell: Cell): SubGap | undefined {
  return cell.status === 'typed' || cell.status === 'raw' || cell.status === 'planned'
    ? cell.subGap
    : undefined;
}

/** A sub-gap names a group of GAP_GROUPS, a note and, when it has one, a positive issue. */
export function checkSubGaps(rows: readonly Row[]): string[] {
  const out: string[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const sub = subGapOf(row[target.key]);
      if (!sub) continue;
      if (!isGroup(sub.group))
        out.push(
          `${where(row, target)} has a sub-gap in group ${sub.group}, which GAP_GROUPS does not define`,
        );
      if (!sub.note.trim()) out.push(`${where(row, target)} has a sub-gap with no note`);
      if (sub.issue !== undefined && !isPositiveInteger(sub.issue)) {
        out.push(
          `${where(row, target)} has a sub-gap naming issue ${sub.issue}, which is not a positive integer`,
        );
      }
    }
  }
  return out;
}

const ISSUE_TOKEN = /(?:^|[\s(;,])#\d+\b|\bissue\s+#\d+/i;
/** The separator of two segments of an evidence string (the evidence grammar, below). */
const SEGMENT_SEPARATOR = '; ';
/** The path that opens a segment: word characters, `@`, `.`, `-`, `/` and the `<platform>` placeholder of the native TypeScript package. */
const SEGMENT_PATH = /^[\w@./<>-]+/;
/** The line list after a path: `:12`, `:4-9, 15`. */
const LINE_LIST = /^:(\d+(?:-\d+)?(?:, \d+(?:-\d+)?)*)/;
/** One parenthetical comment, after the path or after its line list. */
const COMMENT = /^ \([^()]*\)/;
/** What follows a comment when the writer put the lines after it: `:5`, ` 5`. */
const NUMBER_NEXT = /^:?\s*\d/;

/** The number of lines of each file one `checkEvidence` call cites, read once per call. A file that ends
 *  in a newline has one line less than its newlines split into. */
type LineCounts = Map<string, number>;

function linesOf(root: string, file: string, counts: LineCounts): number {
  const known = counts.get(file);
  if (known !== undefined) return known;
  const text = readFileSync(join(root, file), 'utf8');
  const count = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length;
  counts.set(file, count);
  return count;
}

/** The messages of one segment of an evidence string (see `checkEvidence`). */
function checkSegment(
  row: Row,
  segment: string,
  ctx: Context,
  counts: LineCounts,
  anchors: AnchorResolver,
): string[] {
  const label = evidenceLabel(row);
  const path = SEGMENT_PATH.exec(segment)?.[0] ?? '';
  if (!path.includes('/') && !path.includes('.')) {
    return [`${label} names no file of the tree: "${segment}"`];
  }
  const refused = pathDefect(path);
  if (refused !== undefined) return [`${label} names ${path}, which ${refused}`];
  let rest = segment.slice(path.length);
  const listed = LINE_LIST.exec(rest);
  if (listed) rest = rest.slice(listed[0].length);
  const anchored =
    !listed && rest.startsWith(ANCHOR_MARK) ? parseAnchors(rest.slice(1)) : undefined;
  if (anchored?.ok === false)
    return [`${label} has a defective anchor in "${segment}": ${anchored.message}`];
  if (anchored) rest = rest.slice(1 + anchored.length);
  const comment = COMMENT.exec(rest);
  if (comment) rest = rest.slice(comment[0].length);
  if (rest !== '') {
    if (comment && NUMBER_NEXT.test(rest)) {
      return [
        `${label} has a number after its comment in "${segment}": write the lines after the path`,
      ];
    }
    if (comment)
      return [
        `${label} has text after its comment in "${segment}": nothing may follow the comment`,
      ];
    return [`${label} does not follow the evidence grammar: "${segment}"`];
  }
  const full = join(ctx.root, onThisPlatform(path));
  if (!existsSync(full)) return [`${label} names ${path}, which does not exist`];
  if (statSync(full).isDirectory())
    return [`${label} names ${path}, which is a directory; cite a file`];
  if (anchored) {
    return anchored.anchors.flatMap((anchor) => {
      const found = anchors.resolve(path, anchor);
      return found.ok
        ? []
        : [`${label} cites ${path}#${anchor.text}, which does not resolve: ${found.message}`];
    });
  }
  if (!listed) return [];
  const count = linesOf(ctx.root, onThisPlatform(path), counts);
  const out: string[] = [];
  for (const part of listed[1]!.split(', ')) {
    const [from, to = from] = part.split('-').map(Number) as [number, number?];
    if (to! < from!) {
      out.push(`${label} cites ${path}:${part}, which runs backwards`);
    } else if (!(from! >= 1 && to! <= count)) {
      out.push(`${label} cites ${path}:${part}, but the file has ${count} lines`);
    }
  }
  return out;
}

/** The evidence of a row follows this grammar (Rule 11.18). The evidence is segments joined by `'; '`.
 *  A segment is a path, then optionally `:` and a line list (`N` or `N-M`, joined by `', '`), then
 *  optionally one parenthetical comment, and nothing after the comment. A number after the comment is
 *  a defect: the lines go after the path. Every line of the list is checked against the file's length,
 *  and a path with no line list names the whole file. In place of the line list a segment may hold
 *  symbol anchors, `path#Symbol|Class.member~"needle"` (`scripts/symbol-anchors/grammar.ts`): each
 *  must resolve to a declaration (`scripts/symbol-anchors/resolve.ts`), and a segment holds a line
 *  list or anchors, never both. An issue is never evidence: it belongs to the
 *  cell. A directory is not a file, so it is not evidence. Node module paths count. A path is
 *  repository-relative: `pathDefect` refuses an absolute path and a `..` segment. A comment cannot
 *  hold `'; '`, because the separator cuts it into two segments: write the comment without it. */
export function checkEvidence(rows: readonly Row[], ctx: Context): string[] {
  const out: string[] = [];
  const counts: LineCounts = new Map();
  const anchors = new AnchorResolver(ctx.root);
  for (const row of rows) {
    if (ISSUE_TOKEN.test(row.evidence))
      out.push(`${evidenceLabel(row)} names an issue; an issue belongs to the cell`);
    for (const segment of row.evidence.split(SEGMENT_SEPARATOR)) {
      out.push(...checkSegment(row, segment, ctx, counts, anchors));
    }
  }
  return out;
}

/** Every check of the table, in the order `validate()` runs them. */
export const CHECKS: readonly Check[] = [
  { name: 'coverage', run: (rows, sources) => checkCoverage(rows, sources) },
  { name: 'stray', run: (rows, sources) => checkStray(rows, sources) },
  { name: 'hatch-list', run: (_rows, _sources, ctx) => checkHatchList(ctx) },
  { name: 'typed', run: (rows, _sources, ctx) => checkTyped(rows, ctx) },
  { name: 'refused', run: (rows, _sources, ctx) => checkRefused(rows, ctx) },
  { name: 'planned', run: (rows, _sources, ctx) => checkPlanned(rows, ctx) },
  { name: 'raw', run: (rows) => checkRaw(rows) },
  { name: 'gap', run: (rows) => checkGap(rows) },
  { name: 'n/a', run: (rows) => checkNa(rows) },
  { name: 'webgl2-only', run: (rows, _sources, ctx) => checkWebGl2Only(rows, ctx) },
  { name: 'hatch-docs', run: (_rows, _sources, ctx) => checkHatchDocs(ctx) },
  { name: 'sub-gaps', run: (rows) => checkSubGaps(rows) },
  { name: 'evidence', run: (rows, _sources, ctx) => checkEvidence(rows, ctx) },
];

/** Every defect of the table, one message per defect. The test is the gate on them. */
export function validate(
  rows: readonly Row[],
  sources: readonly SourceMember[],
  ctx: Context,
): string[] {
  return CHECKS.flatMap((check) => check.run(rows, sources, ctx));
}

/** The versions the table reads that are not the ones package.json pins (proposal 0059, Unresolved
 *  decisions, item 3). A bake on other versions would write them into the configuration table, so the
 *  bake refuses. One message per version that differs, naming both. */
export function pinMismatches(
  installed: { readonly webgpuTypes: string; readonly typescript: string },
  pinned: { readonly webgpuTypes: string; readonly typescript: string },
): string[] {
  const out: string[] = [];
  if (installed.webgpuTypes !== pinned.webgpuTypes) {
    out.push(
      `@webgpu/types ${installed.webgpuTypes} is installed, and package.json pins ${pinned.webgpuTypes}`,
    );
  }
  if (installed.typescript !== pinned.typescript) {
    out.push(
      `TypeScript ${installed.typescript} is installed, and package.json pins ${pinned.typescript}`,
    );
  }
  return out;
}

// ─── rendering ────────────────────────────────────────────────────────────────────────────────

/** Text outside a code span, on one line: a `<` is written `\<`, so a Markdown renderer shows it and
 *  does not read a tag (`var<immediate>` would otherwise lose the word `immediate`). */
const escText = (text: string): string =>
  text
    .replace(/\s*\n\s*/g, ' ')
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/</g, '\\<')))
    .join('');
/** A table cell: the text of `escText`, and every `|` written `\|`. */
const esc = (text: string): string => escText(text).replace(/\|/g, '\\|');
const issueText = (issue: number | undefined): string => (issue === undefined ? '' : `#${issue}`);

function headOf(cell: Cell): string {
  switch (cell.status) {
    case 'typed':
      return cell.test ? `typed (\`${cell.test}\`)` : 'typed (no test named)';
    case 'raw':
      return `raw (\`${cell.hatch}\`)`;
    case 'refused':
      return `refused (${cell.rule}; portable: ${cell.portable})`;
    case 'planned':
      return `planned (${cell.proposal})`;
    case 'gap':
      return `gap (group ${cell.group}${cell.issue === undefined ? '' : `, ${issueText(cell.issue)}`})`;
    case 'n/a':
      return `n/a (${cell.reason})`;
  }
}

/** One cell as the table shows it: the status, the note, and the sub-gap inside it. */
export function cellText(cell: Cell): string {
  const parts = [headOf(cell)];
  const note = cell.status === 'n/a' ? undefined : cell.note;
  if (note) parts.push(note);
  const sub = subGapOf(cell);
  if (sub) {
    const issue = sub.issue === undefined ? '' : ` (${issueText(sub.issue)})`;
    parts.push(`gap inside: group ${sub.group}${issue}: ${sub.note}`);
  }
  return parts.join('; ');
}

function doorText(door: Door): string {
  switch (door.door) {
    case '§9.3':
      return `§9.3 row \`${door.row}\``;
    case '§10':
      return `§10 capability \`${door.capability}\``;
    case 'none':
      return 'none yet (Rule 11.16)';
  }
}

interface Counts {
  readonly rows: number;
  readonly typed: number;
  readonly raw: number;
  readonly refused: number;
  readonly planned: number;
  readonly gap: number;
  readonly 'n/a': number;
}

/** The status counts of one target over the given rows. */
export function countOf(rows: readonly Row[], target: Target): Counts {
  const out: Record<Status | 'rows', number> = {
    rows: rows.length,
    typed: 0,
    raw: 0,
    refused: 0,
    planned: 0,
    gap: 0,
    'n/a': 0,
  };
  for (const row of rows) out[row[target.key].status] += 1;
  return out;
}

function table(headers: readonly string[], body: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  return [line(headers), line(headers.map(() => '---')), ...body.map(line)].join('\n');
}

const countCells = (c: Counts): string[] =>
  [...STATUSES, 'rows' as const].map((k) => String(k === 'rows' ? c.rows : c[k]));

function countsTable(rows: readonly Row[], withTable: boolean): string {
  const body: string[][] = [];
  const headers = withTable
    ? ['Table', 'Target', ...STATUSES, 'rows']
    : ['Target', ...STATUSES, 'rows'];
  for (const t of TABLES) {
    const inTable = rows.filter((r) => r.table === t);
    for (const target of TARGETS) {
      const c = countOf(inTable, target);
      body.push(withTable ? [t, target.label, ...countCells(c)] : [target.label, ...countCells(c)]);
    }
  }
  for (const target of TARGETS) {
    const c = countOf(rows, target);
    body.push(
      withTable ? ['all', target.label, ...countCells(c)] : [target.label, ...countCells(c)],
    );
  }
  return table(headers, body);
}

function configurationTable(pinned: Pinned): string {
  return table(
    ['Source', 'Table', 'Pinned at', 'Read from'],
    [
      [
        'WebGPU host API',
        'A',
        `\`@webgpu/types\` ${pinned.webgpuTypes.version}`,
        `\`${pinned.webgpuTypes.file.replace('package.json', 'dist/index.d.ts')}\``,
      ],
      [
        'WGSL',
        'B',
        `\`${pinned.wgsl.specRepository}\` commit \`${pinned.wgsl.specCommit}\``,
        '`src/core/spec-conformance/fixtures/wgsl-names.json`',
      ],
      [
        'GLSL ES 3.00',
        'C',
        `\`${pinned.glsl.specRepository}\` commit \`${pinned.glsl.specCommit}\`, revision ${pinned.glsl.documentRevision}, \`${pinned.glsl.specFile}\`, read ${pinned.glsl.read}`,
        '`src/core/spec-conformance/fixtures/glsl-es300-names.json`',
      ],
      [
        'WebGL2 host API',
        'D',
        `TypeScript ${pinned.typescript.version}; \`${pinned.webgl.registryRepository}\` commit \`${pinned.webgl.registryCommit}\` (${pinned.webgl.registryCommitDate}), read ${pinned.webgl.read}`,
        '`node_modules/@typescript/typescript-<platform>/lib/lib.dom.d.ts`; `src/core/spec-conformance/fixtures/webgl-extensions.json`',
      ],
    ].map((row) => row.map(esc)),
  );
}

/** The Source column: the location of each key; for more than two keys, the first and a count. */
function sourceOf(row: Row, locations: ReadonlyMap<string, string>): string {
  const found = row.covers.map((key) => locations.get(key) ?? 'no source');
  const shown = found.length <= 2 ? found : [found[0]!];
  const more = found.length > 2 ? ` +${found.length - 1} more` : '';
  return `${shown.map((loc) => `\`${loc}\``).join('; ')}${more}`;
}

/** One table of the classification, in the compact form. Its columns are Kind, Name, Source, Evidence,
 *  WebGPU, WebGL2 and Note. Note is the row's own note (`Row.note`), last; it is empty when the row
 *  has none. Every cell goes through `esc`, so a `|` in any of them stays inside its cell. */
function tableOf(rows: readonly Row[], locations: ReadonlyMap<string, string>): string {
  return table(
    ['Kind', 'Name', 'Source', 'Evidence', 'WebGPU', 'WebGL2', 'Note'],
    rows.map((row) =>
      [
        row.kind,
        row.name,
        sourceOf(row, locations),
        row.evidence,
        cellText(row.webgpu),
        cellText(row.webgl2),
        row.note ?? '',
      ].map(esc),
    ),
  );
}

function webgl2OnlyLines(rows: readonly Row[]): string[] {
  return rows
    .filter((r) => r.webgl2Only)
    .map((r) =>
      escText(`- ${r.name}: WebGL2 ${cellText(r.webgl2)}; door: ${doorText(r.webgl2Only!)}`),
    );
}

/** One group of the gap register: its gap cells and sub-gaps, per target, and the issues named. */
interface GroupEntry {
  readonly target: string;
  readonly name: string;
  readonly kind: string;
  readonly issue: number | undefined;
}

function groupEntries(rows: readonly Row[], group: GapGroup): GroupEntry[] {
  const out: GroupEntry[] = [];
  for (const row of rows) {
    for (const target of TARGETS) {
      const cell = row[target.key];
      if (cell.status === 'gap' && cell.group === group) {
        out.push({ target: target.label, name: row.name, kind: 'gap', issue: cell.issue });
      }
      const sub = subGapOf(cell);
      if (sub && sub.group === group) {
        out.push({
          target: target.label,
          name: row.name,
          kind: `inside ${cell.status}`,
          issue: sub.issue,
        });
      }
    }
  }
  return out;
}

function gapRegister(rows: readonly Row[]): string[] {
  const out = [
    '## Gap register',
    '',
    'A gap cell has none of the other five statuses: typed, raw, refused, planned or n/a. A sub-gap is the part of a typed, raw or planned cell that has no typed spelling. Each group lists both, and the issues they name.',
  ];
  for (const group of Object.keys(GAP_GROUPS).map(Number) as GapGroup[]) {
    const entries = groupEntries(rows, group);
    const gapCells = (t: string): number =>
      entries.filter((e) => e.target === t && e.kind === 'gap').length;
    const subGaps = (t: string): number =>
      entries.filter((e) => e.target === t && e.kind !== 'gap').length;
    const issues = [
      ...new Set(entries.map((e) => e.issue).filter((i): i is number => i !== undefined)),
    ].sort((a, b) => a - b);
    out.push(
      '',
      `### Group ${group}: ${GAP_GROUPS[group]}`,
      '',
      `Gap cells: WebGPU ${gapCells('WebGPU')}, WebGL2 ${gapCells('WebGL2')}. Sub-gaps: WebGPU ${subGaps('WebGPU')}, WebGL2 ${subGaps('WebGL2')}. Issues named: ${issues.length ? issues.map((i) => `#${i}`).join(', ') : 'none'}.`,
    );
    if (entries.length === 0) {
      out.push('', 'None.');
      continue;
    }
    out.push(
      '',
      ...entries.map((e) =>
        escText(
          `- ${e.target}, ${e.name}: ${e.kind}${e.issue === undefined ? '' : ` (#${e.issue})`}`,
        ),
      ),
    );
  }
  return out;
}

/** The generated document. It is not run through `bun fmt`: docs/capability-coverage.md is in
 *  the `ignorePatterns` of bunfig.toml, its tables have one line per row with no padding, and the coverage test compares
 *  this text byte for byte. */
export function render(
  rows: readonly Row[],
  sources: readonly SourceMember[],
  pinned: Pinned,
): string {
  const locations = new Map(sources.map((s) => [s.key, s.location]));
  const flagged = rows.filter((r) => r.webgl2Only);
  const sections: string[] = [
    SKIP_LINE,
    '# Capability coverage',
    'This file is generated by `scripts/bake-capability-coverage.ts`. Do not edit it by hand. `src/core/spec-conformance/capability-coverage.test.ts` holds it to its sources. Appendix C of `docs/language-design.md` (Rules 11.14 to 11.18) describes it.',
    '## Sources and versions',
    configurationTable(pinned),
    '## Counts',
    'Each count is one status of one target. The rows column counts the rows of the table. A sub-gap is counted in the gap register, not here.',
    countsTable(rows, true),
  ];
  for (const t of TABLES) {
    sections.push(
      `## Table ${t}: ${TABLE_TITLES[t]}`,
      tableOf(
        rows.filter((r) => r.table === t),
        locations,
      ),
    );
  }
  sections.push(
    '## WebGL2-only capabilities',
    `${flagged.length} capabilities are flagged WebGL2-only. Each enters the surface by the door it names (Rule 11.16).`,
    webgl2OnlyLines(rows).join('\n'),
    gapRegister(rows).join('\n'),
  );
  return `${sections.join('\n\n')}\n`;
}

/** The lines between the markers of Appendix C: the counts of all four tables and the WebGL2-only
 *  list with each door. The markers themselves are not part of it. */
export function renderAppendix(rows: readonly Row[]): string {
  const flagged = rows.filter((r) => r.webgl2Only);
  return [
    `The coverage table has ${rows.length} rows in four tables, A to D. Each row has one status on each target.`,
    '',
    'The counts below cover all four tables. A sub-gap is not counted here; the gap register of `docs/capability-coverage.md` lists it.',
    '',
    countsTable(rows, true),
    '',
    `${flagged.length} capabilities are flagged WebGL2-only. Each enters the surface by the door it names (Rule 11.16).`,
    '',
    webgl2OnlyLines(rows).join('\n'),
    '',
  ].join('\n');
}

/** `bun fmt` with the repository's configuration for the file the text is written to. It formats the
 *  Appendix C block of the design document, which is not in the `ignorePatterns` of bunfig.toml; the generated table is
 *  not formatted (see `render`). */
export function formatAppendix(text: string, file: string = DESIGN): string {
  return formatAs(file, text, ROOT);
}

/** The design document with the lines between its two markers replaced. The markers stay byte for byte. */
export function spliceAppendix(design: string, block: string): string {
  const lines = design.split('\n');
  const begins = lines.flatMap((l, i) => (l.startsWith(BEGIN) ? [i] : []));
  const ends = lines.flatMap((l, i) => (l.trim() === END ? [i] : []));
  if (begins.length !== 1 || ends.length !== 1) {
    throw new Error(
      `${DESIGN} must hold one "${BEGIN}" marker and one "${END}" marker; found ${begins.length} and ${ends.length}`,
    );
  }
  const [begin] = begins;
  const [end] = ends;
  if (end! <= begin!) throw new Error(`${DESIGN}: the end marker comes before the begin marker`);
  return [
    ...lines.slice(0, begin! + 1),
    '',
    ...block.trimEnd().split('\n'),
    '',
    ...lines.slice(end),
  ].join('\n');
}

// ─── the command ──────────────────────────────────────────────────────────────────────────────

async function main(args: readonly string[]): Promise<number> {
  const check = args.includes('--check');
  const pkg = JSON.parse(read(ROOT, PACKAGE)) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const mismatches = pinMismatches(
    { webgpuTypes: PINNED.webgpuTypes.version, typescript: PINNED.typescript.version },
    {
      webgpuTypes: pkg.devDependencies?.['@webgpu/types'] ?? 'no pin',
      typescript: pkg.dependencies?.typescript ?? 'no pin',
    },
  );
  if (mismatches.length > 0) {
    for (const mismatch of mismatches) console.error(mismatch);
    console.error(
      'install the pinned versions (bun install), then bake again; nothing was written',
    );
    return 1;
  }
  const sources = readSources(ROOT);
  const ctx = loadContext(ROOT);
  const doc = render(COVERAGE_ROWS, sources, PINNED);
  const block = formatAppendix(renderAppendix(COVERAGE_ROWS), DESIGN);
  const design = spliceAppendix(read(ROOT, DESIGN), block);

  console.log(`capability coverage: ${COVERAGE_ROWS.length} rows, ${sources.length} source keys`);
  for (const t of TABLES) {
    const rows = COVERAGE_ROWS.filter((r) => r.table === t);
    for (const target of TARGETS) {
      const c = countOf(rows, target);
      console.log(
        `  table ${t} ${target.label}: typed ${c.typed}, raw ${c.raw}, refused ${c.refused}, planned ${c.planned}, gap ${c.gap}, n/a ${c['n/a']} (rows ${c.rows})`,
      );
    }
  }
  let defects = 0;
  for (const c of CHECKS) {
    const n = c.run(COVERAGE_ROWS, sources, ctx).length;
    defects += n;
    console.log(`  defects in ${c.name}: ${n}`);
  }
  console.log(`defects: ${defects} (the coverage test is the gate)`);

  if (check) {
    const stale = [
      readIfExists(ROOT, DOC) === doc ? undefined : DOC,
      read(ROOT, DESIGN) === design ? undefined : DESIGN,
    ].filter((f): f is string => f !== undefined);
    if (stale.length > 0) {
      console.error(`out of date: ${stale.join(', ')}; run bun run bake:capability-coverage`);
      return 1;
    }
    console.log('up to date');
    return 0;
  }
  writeFileSync(join(ROOT, DOC), doc);
  writeFileSync(join(ROOT, DESIGN), design);
  console.log(`wrote ${DOC} and the Appendix C block of ${DESIGN}`);
  return 0;
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2)));
}
