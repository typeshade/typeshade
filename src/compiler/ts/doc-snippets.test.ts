// Verifies: Rule 13.8, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileTsSource, type TsCompilerDiagnostic } from './source-file.js';
import { compile } from './compile.js';
import { USE_TYPESHADE } from './directive-statement.js';
import { checkDocuments } from '../../language-service/check.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function readOwnPackage(path: string): string | undefined {
  const inside = /(?:^|\/)node_modules\/typeshade\/(.+)$/.exec(path);
  if (inside === null) return undefined;
  try {
    return readFileSync(join(ROOT, inside[1]!), 'utf8');
  } catch {
    return undefined;
  }
}

const markdownIn = (dir: string): string[] =>
  readdirSync(join(ROOT, dir))
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => `${dir}/${f}`);

const DOC_FILES = ['README.md', 'AUTHORING.md', ...markdownIn('docs'), ...markdownIn('examples')];

interface Fence {
  readonly file: string;
  readonly line: number;
  readonly code: string;
  readonly skip?: string;
}

const FENCE_OPEN = /^```(ts|typescript)\s*$/;
const SKIP_MARKER = /^<!--\s*doc-snippets:\s*skip\s*(.*?)\s*-->$/;
const FILE_HEADER = /^\/\/\s*([A-Za-z0-9_./-]+\.ts)\s*$/;
const DIRECTIVE = new RegExp(`^["']${USE_TYPESHADE}["'];?$`);

function fences(file: string): Fence[] {
  const lines = readFileSync(join(ROOT, file), 'utf8').split('\n');
  const out: Fence[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!FENCE_OPEN.test(lines[i]!.trim())) continue;
    let end = i + 1;
    while (end < lines.length && lines[end]!.trim() !== '```') end++;
    let before = i - 1;
    while (before >= 0 && lines[before]!.trim() === '') before--;
    const marker = before >= 0 ? SKIP_MARKER.exec(lines[before]!.trim()) : null;
    out.push({
      file,
      line: i + 2,
      code: lines.slice(i + 1, end).join('\n'),
      ...(marker ? { skip: marker[1] ?? '' } : {}),
    });
    i = end;
  }
  return out;
}

function splitFiles(code: string): { files: Record<string, string>; entry: string } | undefined {
  const lines = code.split('\n');
  const files: Record<string, string> = {};
  let current: string | undefined;
  let body: string[] = [];
  const flush = () => {
    if (current) files[current] = body.join('\n').trim() + '\n';
  };
  for (const line of lines) {
    const header = FILE_HEADER.exec(line.trim());
    if (header) {
      flush();
      current = header[1]!;
      body = [];
      continue;
    }
    if (!current) {
      if (line.trim() !== '') return undefined;
      continue;
    }
    body.push(line);
  }
  flush();
  const names = Object.keys(files);
  if (names.length < 2) return undefined;
  return { files, entry: names[names.length - 1]! };
}

function firstCodeLine(code: string): string {
  for (const line of code.split('\n')) {
    const t = line.trim();
    if (t !== '') return t;
  }
  return '';
}

type Unit =
  | { kind: 'single'; fence: Fence }
  | { kind: 'multi'; fence: Fence; files: Record<string, string>; entry: string }
  | { kind: 'fragment'; fence: Fence }
  | { kind: 'skipped'; fence: Fence; reason: string }
  | { kind: 'malformed'; fence: Fence };

function classify(fence: Fence): Unit {
  if (fence.skip !== undefined) return { kind: 'skipped', fence, reason: fence.skip };
  const mentionsDirective = fence.code.split('\n').some((l) => DIRECTIVE.test(l.trim()));
  if (!mentionsDirective) return { kind: 'fragment', fence };
  if (DIRECTIVE.test(firstCodeLine(fence.code))) return { kind: 'single', fence };
  const split = splitFiles(fence.code);
  if (split && Object.values(split.files).every((src) => DIRECTIVE.test(firstCodeLine(src)))) {
    return { kind: 'multi', fence, files: split.files, entry: split.entry };
  }
  return { kind: 'malformed', fence };
}

const UNITS = DOC_FILES.flatMap((f) => fences(f).map(classify));

function errorsOf(diagnostics: readonly TsCompilerDiagnostic[]): string[] {
  return diagnostics
    .filter((d) => d.category === 'error')
    .map((d) => `${d.fileName}:${d.line}:${d.character} ${d.code ?? '-'} ${d.message}`);
}

describe('documentation snippets compile', () => {
  it('finds compilation units in the docs', () => {
    const compiled = UNITS.filter((u) => u.kind === 'single' || u.kind === 'multi');
    expect(compiled.length).toBeGreaterThanOrEqual(6);
    expect(UNITS.some((u) => u.fence.file === 'README.md' && u.kind === 'single')).toBe(true);
  });

  it('has no block that claims the directive without being a compilation unit', () => {
    const malformed = UNITS.filter((u) => u.kind === 'malformed').map(
      (u) => `${u.fence.file}:${u.fence.line}`,
    );
    expect(malformed).toEqual([]);
  });

  it('gives every skipped block a reason', () => {
    for (const u of UNITS) {
      if (u.kind !== 'skipped') continue;
      expect(u.reason, `${u.fence.file}:${u.fence.line} skip marker has no reason`).not.toBe('');
    }
  });

  const single = UNITS.filter((u): u is Extract<Unit, { kind: 'single' }> => u.kind === 'single');
  for (const u of single) {
    it(`${u.fence.file}:${u.fence.line} compiles`, () => {
      const r = compileTsSource(u.fence.code, {
        fileName: `${u.fence.file}:${u.fence.line}.ts`,
        requireDirective: true,
        readDocument: readOwnPackage,
      });
      expect(errorsOf(r.diagnostics)).toEqual([]);
    });
    it(`${u.fence.file}:${u.fence.line} draws no error in the editor`, () => {
      const report = checkDocuments(
        [
          {
            path: `${u.fence.file}:${u.fence.line}.ts`,
            uri: `/docs/${u.fence.line}.ts`,
            text: u.fence.code,
          },
        ],
        { readDocument: readOwnPackage },
      );
      expect(
        report.diagnostics
          .filter((d) => d.severity === 'error')
          .map((d) => `${d.line}:${d.column} ${d.source} ${d.code} ${d.message}`),
      ).toEqual([]);
    });
  }

  const multi = UNITS.filter((u): u is Extract<Unit, { kind: 'multi' }> => u.kind === 'multi');
  for (const u of multi) {
    const names = Object.keys(u.files).join(' + ');
    it(`${u.fence.file}:${u.fence.line} compiles as a module (${names})`, () => {
      const r = compile(u.files[u.entry]!, {
        fileName: u.entry,
        readDocument: (f) => u.files[f],
      });
      expect(errorsOf(r.diagnostics)).toEqual([]);
    });
    it(`${u.fence.file}:${u.fence.line} draws no error in the editor (${names})`, () => {
      const report = checkDocuments(
        [{ path: u.entry, uri: `/docs/${u.entry}`, text: u.files[u.entry]! }],
        { readDocument: (uri) => u.files[uri.slice('/docs/'.length)] },
      );
      expect(
        report.diagnostics
          .filter((d) => d.severity === 'error')
          .map((d) => `${d.file}:${d.line}:${d.column} ${d.source} ${d.code} ${d.message}`),
      ).toEqual([]);
    });
  }
});
