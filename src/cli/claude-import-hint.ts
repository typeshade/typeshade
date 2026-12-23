import type { CliHost } from './run.js';
import { resolvePath, relativeTo } from './paths.js';

const DOT_CLAUDE = '.claude/CLAUDE';
const CLAUDE_FILES = ['CLAUDE', DOT_CLAUDE, 'CLAUDE.local'].map((stem) => `${stem}.md`);
const IMPORT_HOPS = 4;

export const isClaudeFile = (path: string): boolean =>
  /(?:^|\/)claude(?:\.local)?\.md$/i.test(path);

export function textLink(dir: string, text: string | undefined): string | undefined {
  const target = text?.trim();
  return target && /^[^\s@#<]+\.md$/i.test(target) ? resolvePath(dir, target) : undefined;
}

function prose(markdown: string): string {
  let fence = '';
  const kept = markdown.split(/\r?\n/).filter((line) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence) {
      fence = mark ?? '';
      return !mark;
    }
    if (mark?.startsWith(fence) && line.trim() === mark) fence = '';
    return false;
  });
  return kept
    .join('\n')
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.replace(/(`+)(?:(?!\1)[^])+?\1/g, ' '))
    .join('\n\n');
}

function parentOf(path: string): string {
  return resolvePath(path, '..');
}

function imports(
  host: CliHost,
  file: string,
  wanted: (path: string) => boolean,
  hops: number,
): boolean {
  const text = host.readFile(file);
  if (text === undefined) return false;
  const dir = parentOf(file);
  const link = textLink(dir, text);
  if (link !== undefined && wanted(link)) return true;
  return [...prose(text).matchAll(/(?<!\S)@((?:\\ |\S)+)/g)].some((match) => {
    const spec = match[1]!.replaceAll('\\ ', ' ');
    const path =
      spec.startsWith('~/') && host.home !== undefined
        ? resolvePath(host.home, spec.slice(2))
        : resolvePath(dir, spec);
    if (wanted(path)) return true;
    return hops > 1 && host.kind(path) === 'file' && imports(host, path, wanted, hops - 1);
  });
}

function claudeFiles(root: string, host: CliHost): string[] {
  const found: string[] = [];
  const global = host.home === undefined ? undefined : resolvePath(host.home, `${DOT_CLAUDE}.md`);
  for (let dir = resolvePath(root, '.'); ; dir = parentOf(dir)) {
    for (const name of CLAUDE_FILES) {
      const path = resolvePath(dir, name);
      if (path !== global && host.kind(path) === 'file') found.push(path);
    }
    if (host.kind(resolvePath(dir, '.git')) !== undefined || parentOf(dir) === dir) return found;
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
  const read = files.some((file) => isAgents(file) || imports(host, file, isAgents, IMPORT_HOPS));
  const [first] = files;
  if (read || first === undefined) return undefined;
  const shown = relativeTo(root, first);
  return `${shown} does not import ${agentsFile}, so Claude Code does not read ${agentsFile} by default. Add the line @${importSpec(first, agents)} to ${shown}.`;
}
