import type { CliHost } from './run.js';
import { resolvePath, relativeTo } from './paths.js';
import { linkText } from './claude-import-hint.js';
import { markdownLines } from './markdown-lines.js';

export const AGENTS_FILE = 'AGENTS.md';

const BEGIN = /^<!-- typeshade:begin\b.*-->(?=[ \t]*$)/;
const END = /^<!-- typeshade:end -->(?=[ \t]*$)/;

const SECTION = [
  '<!-- typeshade:begin (written by `npx typeshade init`; edits inside are replaced) -->',
  '',
  '## TypeShade shaders',
  '',
  '- A `*.shade.ts` file is a TypeShade shader. It is not ordinary TypeScript.',
  '- Check shaders with `npx typeshade check`. Do not judge them by `tsc`: it reports errors on correct shaders.',
  '- The language guide is `AUTHORING.md` of the installed `typeshade` package. Read the headings',
  '  first, then the section you need.',
  "- `Duplicate identifier 'Pick'`, `'Record'` or `'length'` means that the TypeScript default library",
  '  was read beside the shader library. In a shader, run `npx typeshade init`: it adds a missing setting',
  '  or names the one that conflicts. In a TypeShade declaration file, change nothing: the',
  '  declarations are correct.',
  '- Do not edit `*.shade.typeshade.ts`. `npx typeshade sync` generates it.',
  '',
  '<!-- typeshade:end -->',
];

export const agentSection = (eol: string): string => SECTION.join(eol);

const eolOf = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n');

function markedRange(text: string): { start: number; end: number } | undefined {
  if (/[\0\uFFFD]/.test(text))
    throw new Error(
      `${AGENTS_FILE}: this file is not UTF-8 text. Save it as UTF-8 before running typeshade init.`,
    );
  const lines = markdownLines(text).lines.filter((line) => !line.code);
  const marks = (marker: RegExp): { start: number; end: number }[] =>
    lines.flatMap(({ start, text: line }) => {
      const found = marker.exec(line);
      return found ? [{ start, end: start + found[0].length }] : [];
    });
  const begins = marks(BEGIN);
  const ends = marks(END);
  const refuse = (what: string): never => {
    throw new Error(`${AGENTS_FILE}: ${what}. Repair the markers before running typeshade init.`);
  };
  if (begins.length > 1 || ends.length > 1) refuse('it has two TypeShade sections');
  if (begins.length !== ends.length) refuse('it has one TypeShade marker without the other');
  if (!begins.length) return undefined;
  const { start } = begins[0]!;
  if (ends[0]!.start < start) refuse('its TypeShade markers are in the wrong order');
  return { start, end: ends[0]!.end };
}

function edited(original: string | undefined, add: boolean): string | undefined {
  const text = original ?? '';
  const range = markedRange(text);
  if (range) {
    const eol = eolOf(text.slice(range.start, range.end));
    return `${text.slice(0, range.start)}${agentSection(eol)}${text.slice(range.end)}`;
  }
  if (!add) return original;
  const eol = eolOf(text);
  const body = text.replace(/^\uFEFF/, '');
  const gap = !body || /\n\r?\n$/.test(body) ? '' : body.endsWith('\n') ? eol : eol + eol;
  return `${text}${gap}${agentSection(eol)}${eol}`;
}

export interface AgentPlan {
  readonly write?: string;
  readonly section: boolean;
  readonly note?: string;
}

const hasSection = (text: string | undefined): boolean =>
  text !== undefined && markedRange(text) !== undefined;

const skipped = (why: string): AgentPlan => ({
  section: false,
  note: `${AGENTS_FILE} ${why}, so typeshade init did not write the TypeShade section.`,
});

function textTarget(root: string, host: CliHost, text: string | undefined): string | undefined {
  const target = linkText(text);
  if (target === undefined) return undefined;
  const path = !/\s/.test(target) && (target.includes('/') || /\.md$/i.test(target));
  return path || host.kind(resolvePath(root, target)) !== undefined ? target : undefined;
}

function linkPlan(original: string | undefined, add: boolean, to: string): AgentPlan {
  try {
    if (edited(original, add) === original) return { section: hasSection(original) };
  } catch {
    if (!add) return { section: false };
  }
  return skipped(`is a link to ${to}`);
}

export function planAgentInstructions(
  root: string,
  host: CliHost,
  add: boolean,
  read: () => string | undefined,
): AgentPlan {
  const path = resolvePath(root, AGENTS_FILE);
  if (host.isSymbolicLink(path)) {
    const target = host.realPath(path);
    const to =
      target === undefined ? 'an absent file' : relativeTo(host.realPath(root) ?? root, target);
    return linkPlan(host.readFile(path), add, to);
  }
  const original = read();
  const target = textTarget(root, host, original);
  if (target !== undefined) return linkPlan(original, add, target);
  const next = edited(original, add);
  if (next === undefined || next === original) return { section: hasSection(next) };
  if (!hasSection(original) && markdownLines(original ?? '').endsInFence)
    return skipped('ends inside a code fence');
  return { write: next, section: true };
}
