import type { CliHost } from './run.js';
import { resolvePath } from './paths.js';
import { isClaudeFile, textLink } from './claude-import-hint.js';

export const AGENTS_FILE = 'AGENTS.md';

const BEGIN = /(?<=^\uFEFF?)<!-- typeshade:begin\b[^\r\n]*-->(?=[ \t]*\r?$)/gm;
const END = /(?<=^\uFEFF?)<!-- typeshade:end -->(?=[ \t]*\r?$)/gm;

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
  const begins = [...text.matchAll(BEGIN)];
  const ends = [...text.matchAll(END)];
  const refuse = (what: string): never => {
    throw new Error(`${AGENTS_FILE}: ${what}. Repair the markers before running typeshade init.`);
  };
  if (begins.length > 1 || ends.length > 1) refuse('it has two TypeShade sections');
  if (begins.length !== ends.length) refuse('it has one TypeShade marker without the other');
  if (!begins.length) return undefined;
  const start = begins[0]!.index;
  if (ends[0]!.index < start) refuse('its TypeShade markers are in the wrong order');
  return { start, end: ends[0]!.index + ends[0]![0].length };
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

function refusedLink(root: string, host: CliHost, text: string | undefined): string | undefined {
  const path = resolvePath(root, AGENTS_FILE);
  const linked = host.isSymbolicLink(path);
  const target = linked ? host.realPath(path) : textLink(root, text);
  if (linked && target === undefined)
    return `${AGENTS_FILE} is a link to an absent file, so typeshade init does not write the TypeShade section through it.`;
  if (target !== undefined && isClaudeFile(target))
    return `${AGENTS_FILE} is a link to CLAUDE.md, which typeshade init does not edit. It did not write the TypeShade section.`;
  return undefined;
}

export interface AgentPlan {
  readonly write?: string;
  readonly section: boolean;
  readonly note?: string;
}

export function planAgentInstructions(
  root: string,
  host: CliHost,
  original: string | undefined,
  add: boolean,
): AgentPlan {
  const next = edited(original, add);
  const section = next !== undefined && markedRange(next) !== undefined;
  if (next === undefined || next === original) return { section };
  const note = refusedLink(root, host, original);
  return note === undefined ? { write: next, section } : { section: false, note };
}
