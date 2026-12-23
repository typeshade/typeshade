import type { CliHost } from './run.js';
import { resolvePath, relativeTo } from './paths.js';
import { markdownLines } from './markdown-lines.js';

const DOT_CLAUDE = '.claude/CLAUDE';
const CLAUDE_FILES = ['CLAUDE', DOT_CLAUDE, 'CLAUDE.local'].map((stem) => `${stem}.md`);
const IMPORT_HOPS = 4;

export function linkText(text: string | undefined): string | undefined {
  const target = text?.trim();
  return target && !/^[@#<]|[\r\n\0]/.test(target) ? target : undefined;
}

function withoutCodeSpans(paragraph: string): string {
  const runs = [...paragraph.matchAll(/`+/g)];
  const closers: (number | undefined)[] = [];
  const nearest = new Map<number, number>();
  for (let i = runs.length - 1; i >= 0; i--) {
    closers[i] = nearest.get(runs[i]![0].length);
    nearest.set(runs[i]![0].length, i);
  }
  let kept = '';
  let from = 0;
  for (let i = 0; i < runs.length; i++) {
    const closer = closers[i];
    if (closer === undefined) continue;
    kept += `${paragraph.slice(from, runs[i]!.index)} `;
    from = runs[closer]!.index + runs[closer]![0].length;
    i = closer;
  }
  return kept + paragraph.slice(from);
}

function prose(markdown: string): string {
  return markdownLines(markdown)
    .lines.map((line) => line.prose)
    .join('\n')
    .split(/\n[ \t]*\n/)
    .map(withoutCodeSpans)
    .join('\n\n');
}

function parentOf(path: string): string {
  return resolvePath(path, '..');
}

function importsOf(host: CliHost, file: string): string[] {
  const text = host.readFile(file);
  if (text === undefined) return [];
  const dir = parentOf(file);
  const link = linkText(text);
  const specs = [...prose(text).matchAll(/(?<!\S)@((?:\\ |\S)+)/g)].map((match) => {
    const spec = match[1]!.replaceAll('\\ ', ' ');
    return spec.startsWith('~/') && host.home !== undefined
      ? resolvePath(host.home, spec.slice(2))
      : resolvePath(dir, spec);
  });
  return link === undefined ? specs : [resolvePath(dir, link), ...specs];
}

function imported(
  host: CliHost,
  files: readonly string[],
  wanted: (path: string) => boolean,
): boolean {
  const seen = new Set(files);
  let frontier = files;
  for (let hop = 1; hop <= IMPORT_HOPS && frontier.length > 0; hop++) {
    const next: string[] = [];
    for (const path of frontier.flatMap((file) => importsOf(host, file))) {
      if (wanted(path)) return true;
      if (seen.has(path) || host.kind(path) !== 'file') continue;
      seen.add(path);
      next.push(path);
    }
    frontier = next;
  }
  return false;
}

function claudeFiles(root: string, host: CliHost): string[] {
  const found: string[] = [];
  const real = (path: string): string => host.realPath(path) ?? path;
  const global =
    host.home === undefined ? undefined : real(resolvePath(host.home, `${DOT_CLAUDE}.md`));
  let dir = resolvePath(root, '.');
  for (;;) {
    for (const name of CLAUDE_FILES) {
      const path = resolvePath(dir, name);
      if (host.kind(path) === 'file' && real(path) !== global) found.push(path);
    }
    const up = parentOf(dir);
    if (host.kind(resolvePath(dir, '.git')) !== undefined || parentOf(up) === up) return found;
    dir = up;
  }
}

const segments = (path: string): string[] => path.split('/').filter(Boolean);

function importSpec(from: string, to: string): string {
  const base = segments(parentOf(from));
  const target = segments(to);
  let shared = 0;
  while (shared < base.length && base[shared] === target[shared]) shared++;
  return [...base.slice(shared).map(() => '..'), ...target.slice(shared)]
    .join('/')
    .replaceAll(' ', '\\ ');
}

export function claudeImportHint(
  root: string,
  host: CliHost,
  agentsFile: string,
): string | undefined {
  const agents = resolvePath(root, agentsFile);
  const real = host.realPath(agents);
  const isAgents = (path: string): boolean =>
    path === agents || (real !== undefined && host.realPath(path) === real);
  const files = claudeFiles(root, host);
  const read = files.some(isAgents) || imported(host, files, isAgents);
  const [first] = files;
  if (read || first === undefined) return undefined;
  const shown = relativeTo(root, first);
  return `${shown} does not import ${agentsFile}, so Claude Code does not read ${agentsFile} by default. Add the line @${importSpec(first, agents)} to ${shown}.`;
}
