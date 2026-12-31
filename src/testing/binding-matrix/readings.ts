import { compile } from '../../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { programOf, slotOf, type Owner, type Site } from './programs.js';

export interface Reading {
  readonly sites: readonly Site[];
  readonly compiler: readonly string[];
  readonly editor: readonly string[];
}

export interface Difference {
  readonly compiler: readonly string[];
  readonly editor: readonly string[];
}

export function differenceOf({ compiler, editor }: Reading): Difference | undefined {
  const difference = { compiler: beyond(compiler, editor), editor: beyond(editor, compiler) };
  return difference.compiler.length + difference.editor.length === 0 ? undefined : difference;
}

function beyond(lines: readonly string[], other: readonly string[]): readonly string[] {
  const left = [...other];
  return lines.filter((line) => {
    const at = left.indexOf(line);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

interface Line {
  readonly from: 'compiler' | 'editor';
  readonly line: number;
  readonly text: string;
}

const FILE = 'a.shade.ts';

const compilerLines = (source: string): readonly Line[] =>
  compile(source, { fileName: FILE })
    .diagnostics.filter((d) => d.category === 'error')
    .map((d): Line => ({ from: 'compiler', line: d.line - 1, text: `${d.code}: ${d.message}` }));

export function matrixReader(): (sites: readonly Site[]) => readonly Reading[] {
  const service = createTypeshadeLanguageService();
  let version = 0;

  const editorLines = (source: string): readonly Line[] => {
    version += 1;
    service.openDocument(FILE, source, version);
    return service
      .getDiagnostics(FILE)
      .filter((d) => d.severity === 'error')
      .map((d): Line => ({
        from: 'editor',
        line: d.range.start.line,
        text: `${d.source === 'typeshade' ? '' : 'typescript '}${String(d.code)}: ${d.message}`,
      }));
  };

  const read = (sites: readonly Site[]): readonly Reading[] => {
    if (sites.length === 0) return [];
    const { source, owners } = programOf(sites);
    const lines = [...compilerLines(source), ...editorLines(source)];
    if (lines.length === 0 || sites.length === 1) return [readingOf(sites, lines)];
    const refused = refusals(sites, owners, lines);
    if (refused === undefined) return halvesOf(sites).flatMap(read);
    const settled = [...refused].map(([group, own]) => readingOf(group, own));
    const rest = without(sites, [...refused.keys()]);
    return [...settled, ...readRest(rest)];
  };

  const readRest = (sites: readonly Site[]): readonly Reading[] => {
    if (sites.length === 0) return [];
    const { source, owners } = programOf(sites);
    const lines = compilerLines(source);
    if (lines.length === 0) return [readingOf(sites, [])];
    const refused = refusals(sites, owners, lines);
    if (refused === undefined) return read(sites);
    const groups = [...refused.keys()];
    return [...groups.flatMap(read), ...readRest(without(sites, groups))];
  };
  return read;
}

function readingOf(sites: readonly Site[], lines: readonly Line[]): Reading {
  const from = (half: Line['from']): string[] =>
    lines
      .filter((line) => line.from === half)
      .map((line) => line.text)
      .sort();
  return {
    sites,
    compiler: from('compiler'),
    editor: from('editor'),
  };
}

const without = (sites: readonly Site[], groups: readonly (readonly Site[])[]): readonly Site[] => {
  const gone = new Set(groups.flat());
  return sites.filter((site) => !gone.has(site));
};

function refusals(
  sites: readonly Site[],
  owners: readonly Owner[],
  lines: readonly Line[],
): ReadonlyMap<readonly Site[], readonly Line[]> | undefined {
  const owned = lines.map((line) => ({
    line,
    owner: namedOwner(line.text, sites) ?? owners[line.line] ?? { kind: 'program' as const },
  }));
  if (owned.some(({ owner }) => owner.kind === 'program')) return undefined;
  if (owned.some(({ owner }) => owner.kind === 'member')) return new Map([[sites, lines]]);
  const slots = new Set(owned.flatMap(({ owner }) => (owner.kind === 'slot' ? [owner.slot] : [])));
  const byKey = new Map<Site | string, Line[]>();
  for (const { line, owner } of owned) {
    if (owner.kind !== 'slot' && owner.kind !== 'site') continue;
    const slot = owner.kind === 'slot' ? owner.slot : slotOf(owner.site);
    const key = owner.kind === 'slot' || slots.has(slot) ? slot : owner.site;
    byKey.set(key, [...(byKey.get(key) ?? []), line]);
  }
  return new Map(
    [...byKey].map(([key, own]) => [
      typeof key === 'string' ? sites.filter((site) => slotOf(site) === key) : [key],
      own,
    ]),
  );
}

function namedOwner(text: string, sites: readonly Site[]): Owner | undefined {
  if (!text.startsWith('TS8015')) return undefined;
  const slots = [...new Set(sites.map(slotOf))];
  const slot = slots[Number(/uniform 'b(\d+)'/.exec(text)?.[1])];
  if (slot !== undefined) return { kind: 'slot', slot };
  const site = sites[Number(/\bfn (?:site|fn|gn)(\d+)/.exec(text)?.[1])];
  return site === undefined ? undefined : { kind: 'site', site };
}

function halvesOf(sites: readonly Site[]): readonly (readonly Site[])[] {
  const middle = sites.length >> 1;
  return [sites.slice(0, middle), sites.slice(middle)];
}
