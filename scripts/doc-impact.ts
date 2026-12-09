// ═══ What a change owes the prose: every sentence that names what the diff removed or touched ═══
//
// `doc-refs.ts` answers "does every reference still resolve?" on one tree. That catches a file,
// a rule, a code or a script that is gone, but not the two cascades a reviewer misses most:
//
//   1. A NAME that is gone. A bare `oldName` in a sentence is not a reference the tree can
//      resolve on its own (it may be the reader's variable, a WGSL word, a TypeScript one), so
//      no single-tree gate can say it is dead. A DIFF can: the name was exported or declared
//      before this change and is declared nowhere after it, and there it still is, written on a
//      line this change did not touch. That is a must-fix, and `--check` fails on it.
//   2. A MEANING that moved. A function kept its name and changed its contract; a rule kept its
//      number and changed its text; a file was rewritten. Every sentence that describes it may
//      now be false, and no tool can say which. What a tool can do is list them, so that
//      reading them is a step rather than a memory. That is the review list.
//
// WHAT A CHANGE IS MADE OF, and where each part is read:
//
//   removed name     an `export`/`declare` of a name on a `-` line, declared nowhere in the tree
//                    after the change; plus every export `src/__api__/surface.md` lists before
//                    and not after (the bake is the exact public surface, `api-surface.test.ts`)
//   changed shape    a definition line of `src/__api__/surface.md` whose shape changed
//   removed/moved    a file deleted or renamed (the old path)
//   changed file     a file the diff modifies
//   changed rule     a `**Rule N.M.**` paragraph of `docs/language-design.md` with a changed line:
//                    every citation of `Rule N.M`, in prose and in code, is listed for review
//   (a dependency no name or path reveals is a `LINT.IfChange` block: `scripts/ifchange.ts`)
//
// Usage:
//   bun scripts/doc-impact.ts                     working tree against the merge base with main
//   bun scripts/doc-impact.ts --base origin/main  against another base
//   bun scripts/doc-impact.ts --staged            the index against HEAD (what `git commit` takes)
//   bun scripts/doc-impact.ts --check             exit 1 when a must-fix remains
//   bun scripts/doc-impact.ts --markdown          GitHub Markdown, for a job summary
//   bun scripts/doc-impact.ts --hook              a Claude Code PreToolUse hook (stdin: the call)

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  HISTORY_FILES,
  ROOT,
  SKIP_LINE,
  extractRefs,
  git,
  markdownFiles,
  outsideCode,
  sourceFiles,
} from './doc-refs.js';
import { createRequire } from 'node:module';

export interface Mention {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

export interface Impact {
  /** What changed, e.g. "export `foo` removed" or "`src/core/emit.ts` changed". */
  readonly subject: string;
  readonly severity: 'must-fix' | 'review';
  readonly mentions: readonly Mention[];
}

// ─── the diff ──────────────────────────────────────────────────────────────────────────────

export interface Diff {
  /** `null` when the other side is the working tree or the index. */
  readonly base: string;
  readonly staged: boolean;
  readonly deleted: readonly string[];
  /** Renames as [old, new]. */
  readonly renamed: readonly (readonly [string, string])[];
  readonly modified: readonly string[];
  readonly added: readonly string[];
  /** Per file, the head-side line numbers the diff added or changed. */
  readonly touched: ReadonlyMap<string, ReadonlySet<number>>;
  /** Per base-side file, the removed (`-`) lines. */
  readonly removedLines: ReadonlyMap<string, readonly string[]>;
  /** Per base-side file, the base-side line numbers the diff removed. */
  readonly removedAt: ReadonlyMap<string, ReadonlySet<number>>;
}

function diffArgs(base: string, staged: boolean): string[] {
  return staged ? ['--cached', base] : [base];
}

export function readDiff(base: string, staged: boolean): Diff {
  const deleted: string[] = [];
  const renamed: [string, string][] = [];
  const modified: string[] = [];
  const added: string[] = [];
  for (const row of git('diff', '--name-status', '-M', ...diffArgs(base, staged)).split('\n')) {
    const [status, a, b] = row.split('\t');
    if (!status || !a) continue;
    if (status.startsWith('D')) deleted.push(a);
    else if (status.startsWith('R') && b) renamed.push([a, b]);
    else if (status.startsWith('A')) added.push(a);
    else modified.push(a);
  }
  if (!staged) {
    // An untracked file is part of the change the author is about to make.
    for (const f of git('ls-files', '--others', '--exclude-standard').split('\n'))
      if (f) added.push(f);
  }
  const touched = new Map<string, Set<number>>();
  const removedLines = new Map<string, string[]>();
  const removedAt = new Map<string, Set<number>>();
  // A removed line belongs to the base-side path (a deleted file's `+++` is /dev/null); an
  // added line to the head-side path.
  let oldFile = '';
  let newFile = '';
  let at = 0;
  let oldAt = 0;
  let inHunks = false;
  for (const line of git('diff', '-U0', '-M', ...diffArgs(base, staged)).split('\n')) {
    if (line.startsWith('diff --git ')) {
      inHunks = false;
      continue;
    }
    if (!inHunks && line.startsWith('--- ')) {
      oldFile = line.slice(4).replace(/^a\//, '');
      continue;
    }
    if (!inHunks && line.startsWith('+++ ')) {
      newFile = line.slice(4).replace(/^b\//, '');
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      inHunks = true;
      oldAt = Number(hunk[1]);
      at = Number(hunk[2]);
      continue;
    }
    if (!inHunks) continue;
    if (line.startsWith('+')) {
      if (!touched.has(newFile)) touched.set(newFile, new Set());
      touched.get(newFile)!.add(at++);
    } else if (line.startsWith('-')) {
      if (!removedLines.has(oldFile)) removedLines.set(oldFile, []);
      removedLines.get(oldFile)!.push(line.slice(1));
      if (!removedAt.has(oldFile)) removedAt.set(oldFile, new Set());
      removedAt.get(oldFile)!.add(oldAt++);
    }
  }
  return { base, staged, deleted, renamed, modified, added, touched, removedLines, removedAt };
}

/** A file's text on the base side of the diff, or `''` when it did not exist there. */
export function atBase(diff: Diff, file: string): string {
  try {
    return git('show', `${diff.base}:${file}`);
  } catch {
    return '';
  }
}

/** A file's text on the head side: the index when staged, the working tree otherwise. */
export function atHead(diff: Diff, file: string): string {
  if (diff.staged) {
    try {
      return git('show', `:${file}`);
    } catch {
      return '';
    }
  }
  return existsSync(join(ROOT, file))
    ? readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')
    : '';
}

// ─── the parts of a change ─────────────────────────────────────────────────────────────────

const DECLARATION =
  /^\s*(?:export\s+(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?|declare\s+)(?:function\*?|const|let|var|class|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)/;

/** Names a `-` line declared. */
export function declaredNames(lines: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const line of lines) {
    const m = DECLARATION.exec(line);
    if (m) out.add(m[1]!);
  }
  return out;
}

/** The text with comments dropped and the inside of a string or template emptied, lines kept. */
function withoutCommentsAndStrings(text: string): string {
  return text.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\[\s\S])*`/g,
    (m) => (m.startsWith('/') ? m.replace(/[^\n]/g, ' ') : m[0]! + m[0]!),
  );
}

const MEMBER =
  /^\s*(?:(?:public|private|protected|static|readonly|abstract|override|declare|async|accessor)\s+)*(?:(?:get|set)\s+)?\*?\s*([A-Za-z_$][\w$]*)\s*[?!]?\s*(?:[(<:=;]|$)/;

/**
 * The names a class, an interface or an object type declares as a member (a method, a property, a
 * getter or a setter), in one TypeScript source. A method body, an object literal and a block are
 * not read: a call such as `draw(a)` in a body declares nothing.
 */
export function memberNames(text: string): Set<string> {
  const out = new Set<string>();
  const stack: { type: boolean; parens: number }[] = [];
  let top = { type: false, parens: 0 };
  let seg = '';
  const flush = (): void => {
    const m = top.type ? MEMBER.exec(seg) : null;
    if (m) out.add(m[1]!);
    seg = '';
  };
  for (const ch of withoutCommentsAndStrings(text)) {
    if (ch === '(' || ch === '[') top.parens++;
    else if (ch === ')' || ch === ']') top.parens = Math.max(0, top.parens - 1);
    if (ch === '{') {
      const type =
        top.parens === 0 &&
        (/\b(?:class|interface)\b/.test(seg) ||
          /\btype\s+[A-Za-z_$][\w$]*[^;]*=\s*$/.test(seg) ||
          (top.type && /[:&|]\s*$/.test(seg)));
      flush();
      stack.push(top);
      top = { type, parens: 0 };
    } else if (ch === '}') {
      flush();
      top = stack.pop() ?? { type: false, parens: 0 };
      seg = '';
    } else if (ch === ';' || (top.type && top.parens === 0 && (ch === ',' || ch === '\n'))) {
      flush();
    } else seg += ch;
  }
  flush();
  return out;
}

/** The export names `src/__api__/surface.md` lists, and each definition's shape line by name. */
export function surface(text: string): { names: Set<string>; shapes: Map<string, string> } {
  const names = new Set<string>();
  const shapes = new Map<string, string>();
  let inFence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence && /^[A-Za-z_$][\w$]*$/.test(line)) names.add(line);
    const shape = /^(\S+#([A-Za-z_$][\w$]*))\s{2,}(.*)$/.exec(line);
    if (shape) shapes.set(shape[1]!, `${shape[2]}\u0000${shape[3]}`);
  }
  return { names, shapes };
}

/**
 * The exports whose shape differs between two bakes of the surface, each with the definition key
 * of its head side. A definition is keyed by its file and its name, so one that moved to another
 * file has a new key and no shape of that key to compare: it is the same export all the same, so
 * a move that changed the shape is a reshaped export and a move alone is none (`PackOptions` moved
 * from `manifest-types.ts` to `manifest.ts` as it gained `emit`, and no check saw either).
 */
export function reshapedExports(
  before: ReturnType<typeof surface>,
  after: ReturnType<typeof surface>,
): { readonly name: string; readonly key: string }[] {
  const nameOf = (shape: string): string => shape.split('\u0000')[0]!;
  // What each definition the change left out was, by name: a definition of the same name in
  // another file is what it became.
  const left = new Map<string, string>();
  for (const [key, shape] of before.shapes)
    if (!after.shapes.has(key)) left.set(nameOf(shape), shape);
  const out: { name: string; key: string }[] = [];
  for (const [key, shape] of after.shapes) {
    const old = before.shapes.get(key) ?? left.get(nameOf(shape));
    if (old !== undefined && old !== shape) out.push({ name: nameOf(shape), key });
  }
  return out;
}

/** Rule numbers whose paragraph in `docs/language-design.md` contains a touched line. */
export function changedRules(text: string, touched: ReadonlySet<number>): Set<string> {
  const out = new Set<string>();
  let current: string | null = null;
  text.split('\n').forEach((line, i) => {
    const rule = /^\*\*Rule (\d+\.\d+)\.\*\*/.exec(line);
    if (rule) current = rule[1]!;
    else if (/^#{1,6} /.test(line)) current = null;
    if (current && touched.has(i + 1)) out.add(current);
  });
  return out;
}

// ─── where the prose names a thing ─────────────────────────────────────────────────────────

const lineCache = new Map<string, string[]>();
function linesOf(file: string): string[] {
  let lines = lineCache.get(file);
  if (!lines) {
    lines = existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), 'utf8').split('\n') : [];
    lineCache.set(file, lines);
  }
  return lines;
}

/** The prose a mention can live in: Markdown outside the history files. */
function proseFiles(): string[] {
  return markdownFiles().filter((f) => !HISTORY_FILES.has(f));
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Backticked mentions of an identifier: `name`, `name(…)`, `name<…>`, `.name`, `Owner.name`. */
export function nameMentions(name: string, files = proseFiles()): Mention[] {
  // A short lowercase name is an English word as well (`none`, `sum`). The loose test below finds
  // it in every sentence that has two code spans, between the closing tick of one and the opening
  // tick of the next, in `Change: none`, and in a value such as `else none`. For such a name a
  // mention is a call or a type-argument form, or a member form, which no sentence uses as a word:
  // `none(…)`, `none<…>`, `.none`, `Owner.none`.
  //
  // A code span is read as one: the ticks are paired from the start of the line, so the text
  // between the closing tick of one span and the opening tick of the next is prose, not code. A
  // name that is an English word as well (`diagnostic`, change 0132) was found in every sentence
  // that said "diagnostic" between two code spans. A path segment (`src/compiler/ts/diagnostic.ts`)
  // names a file, which the file checks below follow, and not the declaration.
  // A span of four words or more with no code punctuation is a phrase, such as a test's title
  // (`one mistake, one diagnostic, in compile() and in the editor`), and not the declaration either.
  const inSpan = /^[a-z]{2,5}$/.test(name)
    ? new RegExp(
        `(?:(?<![\\w$])${escape(name)}[(<]|(?<=[\\w$)\\]]\\.|(?<![\\w$])\\.)${escape(name)}(?![\\w$]))`,
      )
    : new RegExp(`(?<![\\w$/])${escape(name)}(?![\\w$]|\\.(?:ts|mts|mjs|js|md|json)\\b)`);
  const phrase = /^[A-Za-z][\w'’,.()-]*(?: [\w'’,.()-]+){3,}$/;
  const mentioned = (text: string): boolean =>
    [...text.matchAll(/`([^`\n]*)`/g)].some((m) => !phrase.test(m[1]!) && inSpan.test(m[1]!));
  const out: Mention[] = [];
  for (const file of files) {
    linesOf(file).forEach((text, i) => {
      if (mentioned(text)) out.push({ file, line: i + 1, text: text.trim() });
    });
  }
  return out;
}

/** Every place a file is named: a resolved path reference in the prose, or a `.md` path in code. */
export function fileMentions(path: string): Mention[] {
  const out: Mention[] = [];
  const tail = path.split('/').slice(-2).join('/');
  const base = path.split('/').pop()!;
  for (const file of [...proseFiles(), ...(path.endsWith('.md') ? sourceFiles() : [])]) {
    for (const ref of extractRefs(file)) {
      if (ref.kind !== 'path') continue;
      const t = ref.text.replace(/(:\d+(-\d+)?|#.*)$/, '').replace(/^(\.\.?\/)+/, '');
      if (out.some((m) => m.file === file && m.line === ref.line)) continue;
      if (
        t === path ||
        path.endsWith(`/${t}`) ||
        (t.includes('/') && t.endsWith(tail)) ||
        t === base
      ) {
        out.push({ file, line: ref.line, text: linesOf(file)[ref.line - 1]?.trim() ?? ref.text });
      }
    }
  }
  return out;
}

export function ruleMentions(rule: string): Mention[] {
  const re = new RegExp(`\\bRule ${escape(rule)}(?![\\d])`);
  const out: Mention[] = [];
  for (const file of [...proseFiles(), ...sourceFiles()]) {
    if (file === 'docs/language-design.md') continue;
    linesOf(file).forEach((text, i) => {
      if (re.test(text)) out.push({ file, line: i + 1, text: text.trim() });
    });
  }
  return out;
}

// ─── the impact ────────────────────────────────────────────────────────────────────────────

const SURFACE = 'src/__api__/surface.md';

/** The ambient library, loaded on first use. It is the compiler's front end (it imports
 *  `typescript`), and a repository downstream runs `downstream-impact.ts`, which imports this
 *  file, from the pinned sources with nothing installed: a top-level import made every such run
 *  fail before it read a line. */
let ambient: string | undefined;
function shadeDts(): string {
  ambient ??= (
    createRequire(import.meta.url)('../src/language-service/ambient.js') as { SHADE_DTS: string }
  ).SHADE_DTS;
  return ambient;
}

/** A change proposal (`changes/NNNN-*.md`). Its record names the spelling it replaces and the
 *  alternatives it weighed, and an implementation that removes such a name leaves the record
 *  true: a removed name it mentions is no must-fix, as in `CHANGELOG.md`. A removed file it
 *  names is still one, and `doc-refs.ts` still reads every reference it makes. */
export function isProposal(file: string): boolean {
  return /^changes\/\d{4}-[^/]+\.md$/.test(file);
}

/** A record whose sentences a change does not rewrite: a proposal, and the owner's decisions
 *  (`docs/owner-decisions.md`), which hold the owner's words and name the proposals that apply
 *  them, and which only the owner changes. A removed name either mentions is no must-fix. */
export function isRecord(file: string): boolean {
  return isProposal(file) || file === 'docs/owner-decisions.md';
}

/** Whether a mention sits on a line that carries `<!-- doc-refs: skip — reason -->`, or right
 *  under one: a sentence that must name something absent, as `doc-refs.ts` reads the marker. A
 *  Markdown heading carries it on the first line under it instead, which belongs to its own
 *  section (surface §78 keeps its title, change 0131). A removed name such a line mentions is no
 *  must-fix. */
export function isWaived(m: Mention): boolean {
  const lines = linesOf(m.file);
  const marked = (i: number): boolean => SKIP_LINE.test(outsideCode(lines[i] ?? ''));
  if (marked(m.line - 1) || (m.line > 1 && marked(m.line - 2))) return true;
  if (!/^#{1,6} /.test(lines[m.line - 1] ?? '')) return false;
  let below = m.line;
  while (below < lines.length && lines[below]!.trim() === '') below++;
  return marked(below);
}

export function impactOf(
  diff: Diff,
  read: {
    sourceAtHead?: (file: string) => string;
    ambientLibrary?: () => string;
  } = {},
): Impact[] {
  const impacts: Impact[] = [];
  const untouched = (m: Mention): boolean => !diff.touched.get(m.file)?.has(m.line);

  // 1. Names that are gone.
  const removed = new Map<string, string>();
  for (const [file, lines] of diff.removedLines) {
    if (!/\.(ts|mts|mjs)$/.test(file) || file.endsWith('.test.ts')) continue;
    for (const name of declaredNames(lines))
      removed.set(name, `\`${name}\` no longer declared (was in \`${file}\`)`);
  }
  const before = surface(atBase(diff, SURFACE));
  const after = surface(atHead(diff, SURFACE));
  for (const name of before.names) {
    if (!after.names.has(name))
      removed.set(name, `export \`${name}\` removed from the public surface`);
  }
  if (removed.size) {
    const headFiles = sourceFiles()
      .filter((f) => !f.endsWith('.test.ts'))
      .map((f) => (read.sourceAtHead ?? ((file) => atHead(diff, file)))(f));
    const headSources = headFiles.join('\n');
    const members = new Set<string>();
    for (const text of headFiles) for (const name of memberNames(text)) members.add(name);
    for (const [name, subject] of removed) {
      // Still declared somewhere, or re-exported under the name: moved, not gone. (The bake is
      // not consulted here: a stale `surface.md` must not hide a removal it has not caught up with.)
      const kept = new RegExp(
        `(?:(?:export|declare)[^\\n]*?\\b(?:function\\*?|const|let|var|class|interface|type|enum|namespace)\\s+${escape(name)}\\b)|(?:export\\s*\\{[^}]*\\b${escape(name)}\\b)`,
      );
      if (kept.test(headSources)) continue;
      // A class, an interface or an object type that still declares the name as a member: the
      // sentences name that member, not the removed export (`draw()` of the runtime).
      if (members.has(name)) continue;
      // A builtin the ambient library now generates from `core.def` (0017,
      // `builtin-signatures.ts`) has no `declare function` line in any source file, and is
      // declared all the same: the library the editor reads is the one to ask.
      if (
        new RegExp(`^declare function ${escape(name)}\\b`, 'm').test(
          (read.ambientLibrary ?? shadeDts)(),
        )
      )
        continue;
      if (name.length < 3) continue;
      const mentions = nameMentions(name).filter(
        (m) => untouched(m) && !isRecord(m.file) && !isWaived(m),
      );
      if (mentions.length) impacts.push({ subject, severity: 'must-fix', mentions });
    }
  }

  // 2. Files that are gone.
  for (const path of [...diff.deleted, ...diff.renamed.map(([a]) => a)]) {
    const to = diff.renamed.find(([a]) => a === path)?.[1];
    const mentions = fileMentions(path).filter(untouched);
    if (mentions.length) {
      impacts.push({
        subject: to ? `\`${path}\` moved to \`${to}\`` : `\`${path}\` deleted`,
        severity: 'must-fix',
        mentions,
      });
    }
  }

  // 3. Shapes that changed.
  for (const { name, key } of reshapedExports(before, after)) {
    const mentions = nameMentions(name);
    if (mentions.length)
      impacts.push({
        subject: `the shape of \`${name}\` changed (\`${key.split('#')[0]}\`)`,
        severity: 'review',
        mentions,
      });
  }

  // 4. Rules whose text changed.
  const ld = 'docs/language-design.md';
  const ldTouched = diff.touched.get(ld);
  if (ldTouched) {
    for (const rule of changedRules(atHead(diff, ld), ldTouched)) {
      const mentions = ruleMentions(rule);
      if (mentions.length)
        impacts.push({ subject: `the text of Rule ${rule} changed`, severity: 'review', mentions });
    }
  }

  // 5. Files that changed. (A dependency no name reveals is a LINT.IfChange block: scripts/ifchange.ts.)
  const changed = [...diff.modified, ...diff.renamed.map(([, b]) => b), ...diff.added].filter(
    (f) => !f.endsWith('.md') && !f.includes('__emit-goldens__') && f !== SURFACE,
  );
  for (const path of changed) {
    const mentions = /\.test\.ts$/.test(path) ? [] : fileMentions(path);
    if (mentions.length)
      impacts.push({ subject: `\`${path}\` changed`, severity: 'review', mentions });
  }
  return impacts;
}

// ─── output ────────────────────────────────────────────────────────────────────────────────

const MAX_MENTIONS = 12;

export function render(impacts: readonly Impact[], diff: Diff, markdown: boolean): string {
  const docsTouched = new Set([...diff.modified, ...diff.added, ...diff.renamed.map(([, b]) => b)]);
  const out: string[] = [];
  const section = (title: string, rows: readonly Impact[]): void => {
    if (!rows.length) return;
    out.push(markdown ? `### ${title}\n` : `\n${title}\n${'─'.repeat(title.length)}`);
    for (const impact of rows) {
      out.push(markdown ? `- **${impact.subject}**` : `\n• ${impact.subject.replace(/`/g, '')}`);
      for (const m of impact.mentions.slice(0, MAX_MENTIONS)) {
        const flag = docsTouched.has(m.file) ? ' (file edited in this change)' : '';
        const text = m.text.length > 110 ? `${m.text.slice(0, 107)}…` : m.text;
        out.push(
          markdown
            ? `  - \`${m.file}:${m.line}\`${flag}`
            : `    ${m.file}:${m.line}${flag}  ${text}`,
        );
      }
      if (impact.mentions.length > MAX_MENTIONS)
        out.push(`    … and ${impact.mentions.length - MAX_MENTIONS} more`);
    }
  };
  const mustFix = impacts.filter((i) => i.severity === 'must-fix');
  const review = impacts.filter((i) => i.severity === 'review');
  if (markdown) out.push('## Documentation impact\n');
  section('Must fix: the prose still names what this change removed', mustFix);
  section('Review: the prose that describes what this change touched', review);
  if (!impacts.length)
    out.push(
      markdown
        ? 'No prose names what this change removed or touched.'
        : 'No prose names what this change removed or touched.',
    );
  return out.join('\n');
}

function defaultBase(): string {
  for (const ref of ['origin/main', 'main']) {
    try {
      return git('merge-base', ref, 'HEAD').trim();
    } catch {
      /* next */
    }
  }
  return 'HEAD';
}

// The first Python that imports doorstop, which runs `scripts/doorstop-check.py`. The names are the
// usual ones: `py` is the Windows launcher. Null when none imports it, and the check is skipped.
function doorstopPython(): string | null {
  for (const py of ['python3', 'python', 'py']) {
    const probe = spawnSync(py, ['-c', 'import doorstop'], { encoding: 'utf8' });
    if (!probe.error && probe.status === 0) return py;
  }
  return null;
}

// ─── shared commit checks and the Claude Code adapter ──────────────────────────────────────────────────────────────────
//
// LINT.IfChange(hook)
// Shared by scripts/precommit.ts (CLI and Git hooks) and the Claude PreToolUse adapter.
// File checks run before Git obtains the message; message-dependent checks run in commit-msg.
// The Claude adapter checks an imminent git commit early. Problems produce exit 2:
//
//   must-fix             a removed name or file that the prose still names on an untouched line
//   dead reference       a path, anchor, section, rule, code or script the prose or a comment
//                        names and the tree does not have (scripts/doc-refs.ts)
//   IfChange unmet       a LINT.IfChange block changed and a ThenChange target did not, and the
//                        message carries no `NO_IFTTT=<reason>` (scripts/ifchange.ts)
//   traceability         reqs/ is stale (`bun run reqs:sync`), or Doorstop, when installed, finds
//                        an unreviewed rule, a suspect link or a lost reference (reqs/README.md)
//   open review items    prose that describes what the commit changes, in files it leaves alone,
//                        and no `Docs-Impact:` trailer
//   (a merge is judged against each parent, and reports a finding only when both give it:
//   scripts/commit-diffs.ts)
//   change proposal      the commit touches a rule, an export or a downstream-visible surface,
//                        and the message names no accepted proposal it stays inside with a
//                        `Change: NNNN` line, nor says `Change: none, <reason>` (scripts/changes.ts)
//
// The trailer is the agent's statement that it read the listed prose and found it still true
// (`Docs-Impact: reviewed, AUTHORING.md#fp64 still describes the lowering`), or that the change
// has none (`Docs-Impact: none, test-only`). It stays in the history, where a reviewer sees it.
// The trailer answers only the review list: nothing in a message waives a must-fix or a suspect
// link, which are fixed or reviewed, never declared.

export type CommitPhase = 'files' | 'message' | 'all';

/** Shared commit policy. Git/CLI callers run it against an exported index snapshot;
 * the Claude adapter retains its early working-tree preflight before Git takes its index. */
export async function checkCommit(
  diff: Diff,
  message: string,
  phase: CommitPhase = 'all',
  other?: Diff,
): Promise<number> {
  const report: string[] = [];
  const onBoth = <T>(own: T[], theirs: T[] | undefined, key: (item: T) => string): T[] => {
    if (!theirs) return own;
    const keys = new Set(theirs.map(key));
    return own.filter((item) => keys.has(key(item)));
  };
  const impacts = onBoth(
    impactOf(diff),
    other && impactOf(other),
    (impact) => `${impact.severity}\u0000${impact.subject}`,
  );
  if (phase !== 'message') {
    const mustFix = impacts.filter((i) => i.severity === 'must-fix');
    if (mustFix.length) {
      report.push(
        `${render(mustFix, diff, false)}\n\nThe prose above still names what this commit removes, on lines it leaves ` +
          'alone. Update or delete each sentence (CHANGELOG.md and docs/HISTORY.md are exempt).',
      );
    }

    const { deadRefs, formatRef } = await import('./doc-refs.js');
    const dead = deadRefs();
    if (dead.length) {
      report.push(
        `References the tree does not have:\n${dead.map((r) => `    ${formatRef(r)}`).join('\n')}\n\n` +
          'Name what the tree has now, or mark a sentence that must name something absent with ' +
          '`<!-- doc-refs: skip — reason -->`.',
      );
    }

    const { staticProblems } = await import('./ifchange.js');
    const broken = staticProblems();
    if (broken.length) {
      report.push(
        `LINT.IfChange blocks that are malformed:\n${broken.map((p) => `    ${p.file}:${p.line}  ${p.message}`).join('\n')}`,
      );
    }
    const { stale } = await import('./reqs-sync.js');
    const drift = stale();
    if (drift.length) {
      report.push(
        `reqs/ is stale:\n${drift.map((d) => `    ${d}`).join('\n')}\n\nRun \`bun run reqs:sync\`, then \`python scripts/doorstop-check.py -C\` (reqs/README.md).`,
      );
    } else {
      const py = doorstopPython();
      const check = join(ROOT, 'scripts', 'doorstop-check.py');
      const ds = py
        ? spawnSync(py, [check, '--project', ROOT, '-C', '-e', '-F'], {
            cwd: ROOT,
            encoding: 'utf8',
          })
        : null;
      if (ds && !ds.error && ds.status !== 0) {
        const output = [ds.stdout, ds.stderr]
          .join('\n')
          .split('\n')
          .filter((l) => l.trim() !== '');
        // With no ERROR or WARNING line (a traceback, or the version check), show the output's end.
        const flagged = output.filter((l) => /ERROR|WARNING/.test(l));
        const shown = flagged.length ? flagged : output.slice(-8);
        const lines = shown.length ? shown : [`the check exited ${ds.status} and printed nothing`];
        const advice = flagged.length
          ? 'Read each flagged item, bring it in line, then ' +
            '`doorstop review <RULE>` / `doorstop clear <SURF>` (reqs/README.md). A new item needs ' +
            '`doorstop review <ID>` after a person reads it. Never review or clear what you have not read.'
          : 'The check itself failed; fix it, then run it again.';
        report.push(`Doorstop:\n${lines.map((l) => `    ${l}`).join('\n')}\n\n${advice}`);
      }
    }
  }
  if (phase !== 'files') {
    const { unmet, describeUnmet, waiver } = await import('./ifchange.js');
    const misses = onBoth(unmet(diff), other && unmet(other), describeUnmet);
    if (misses.length && !waiver(message)) {
      report.push(
        `LINT.IfChange blocks this commit changes without their ThenChange targets:\n${misses.map((u) => `    ${describeUnmet(u)}`).join('\n')}\n\n` +
          'Change each target to match, or, if it truly needs no change, say why in the message: `NO_IFTTT=<reason>`.',
      );
    }

    const committedDocs = new Set([
      ...diff.modified,
      ...diff.added,
      ...diff.renamed.map(([, b]) => b),
    ]);
    const openReview = impacts.filter(
      (i) => i.severity === 'review' && i.mentions.some((m) => !committedDocs.has(m.file)),
    );
    if (openReview.length && !/^\s*Docs-Impact:\s*\S/m.test(message)) {
      report.push(
        `${render(openReview, diff, false)}\n\nThe prose above describes what this commit changes, and the commit leaves it alone. ` +
          'Read each location and fix what is no longer true; then add a trailer that says what you found, ' +
          'for example `Docs-Impact: reviewed, the listed sections still hold` or `Docs-Impact: none, internal refactor`.',
      );
    }

    const { intersectTouched, judge, touchedBy, proposalsAt } = await import('./changes.js');
    const touched = touchedBy(diff);
    const verdict = judge(
      other ? intersectTouched(touched, touchedBy(other)) : touched,
      message,
      proposalsAt('HEAD'),
    );
    if (verdict.problems.length) {
      report.push(
        `Change proposal (changes/README.md):\n${verdict.problems.map((p) => `    ${p}`).join('\n')}`,
      );
    }
  }
  if (!report.length) return 0;
  process.stderr.write(`${report.join('\n\n────────\n\n')}\n`);
  return 2;
}

// The checks read the tree that holds this script (ROOT). A commit in another work tree is judged by
// that tree's own copy, run with that tree as its cwd. Null means: judge ROOT here.
async function judgeOtherTree(command: string, input: HookInput): Promise<number | null> {
  if (process.env.TYPESHADE_DOCS_ROOT || process.env.TYPESHADE_HOOK_REEXEC) return null;
  const { commitDirectory, topLevelOf, sameDirectory } = await import('./hook-target.js');
  const top = topLevelOf(commitDirectory(command, input.cwd ?? process.cwd()));
  if (top === null) return 0;
  if (sameDirectory(top, ROOT)) return null;
  const entry = join(top, 'scripts', 'doc-impact.ts');
  if (!existsSync(entry)) return 0;
  const run = spawnSync(process.execPath, [entry, '--hook'], {
    cwd: top,
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, TYPESHADE_HOOK_REEXEC: '1' },
  });
  process.stderr.write(run.stderr ?? '');
  return run.error ? 2 : (run.status ?? 2);
}

type HookInput = { cwd?: string; tool_input?: { command?: string } };

async function hook(): Promise<number> {
  let input: HookInput;
  try {
    input = JSON.parse(readFileSync(0, 'utf8')) as typeof input;
  } catch {
    process.stderr.write('Invalid Claude hook input: expected JSON.\n');
    return 2;
  }
  const command = input?.tool_input?.command ?? '';
  if (typeof command !== 'string') {
    process.stderr.write('Invalid Claude hook input: command must be a string.\n');
    return 2;
  }
  if (!/(^|[;&|\s])git\s+(?:-C\s+\S+\s+)?commit\b/.test(command)) return 0;
  const redirected = await judgeOtherTree(command, input);
  if (redirected !== null) return redirected;
  let message = command;
  const { messageFileOf } = await import('./hook-target.js');
  const file = messageFileOf(command, input?.cwd ?? process.cwd());
  if (file && existsSync(file)) message += readFileSync(file, 'utf8');
  const all = /\scommit\b[^|;&]*\s(-a|--all|-\w*a\w*)\b/.test(command);
  // A merge in progress is judged by what it adds beyond both parents, as the Git hooks judge it
  // (`scripts/commit-diffs.ts`). Any other commit is judged against HEAD.
  const { readCommitDiffs } = await import('./commit-diffs.js');
  const { diff, other } = readCommitDiffs(!all);
  return checkCommit(diff, message, 'all', other);
}

// LINT.ThenChange(AGENTS.md:docs-follow-the-code, CLAUDE.md:the-prose-follows-the-code)

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes('--hook')) process.exit(await hook());
  const staged = args.includes('--staged');
  const baseAt = args.indexOf('--base');
  const base =
    baseAt >= 0
      ? git('merge-base', args[baseAt + 1]!, 'HEAD').trim()
      : staged
        ? 'HEAD'
        : defaultBase();
  const diff = readDiff(base, staged);
  const impacts = impactOf(diff);
  console.log(render(impacts, diff, args.includes('--markdown')));
  const mustFix = impacts.filter((i) => i.severity === 'must-fix').length;
  process.exit(args.includes('--check') && mustFix ? 1 : 0);
}
