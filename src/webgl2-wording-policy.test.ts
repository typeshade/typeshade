import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { COVERAGE_ROWS, na, type Row } from './core/coverage/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const PHRASE =
  /\bWebGPU[- ]only\b(?! preference)|\bonly on WebGPU\b|\bon WebGPU only\b|\bno WebGL2 form\b/gi;

const DOCUMENTS = [
  'README.md',
  'AUTHORING.md',
  'docs/use-typeshade-surface.md',
  'docs/capability-coverage.md',
];

const TARGETS = ['webgpu', 'webgl2'] as const;

function files(dir: string, keep: (path: string) => boolean): string[] {
  return readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
    .map((path) => join(dir, path).split(sep).join('/'))
    .filter(keep);
}

function phraseSites(path: string, text: string): string[] {
  return text
    .split('\n')
    .flatMap((line, i) => [...line.matchAll(PHRASE)].map((m) => `${path}:${i + 1}: "${m[0]}"`));
}

function notApplicableYet(rows: readonly Row[]): string[] {
  return rows.flatMap((row) =>
    TARGETS.flatMap((target) => {
      const cell = row[target];
      return cell.status === 'n/a' && /not supported yet/i.test(cell.reason)
        ? [`${row.table} ${row.name} (${target}): ${cell.reason}`]
        : [];
    }),
  );
}

function authorFacingTexts(): string[] {
  const sources = files(
    'src',
    (path) => path.endsWith('.ts') && !path.endsWith('.test.ts') && !path.endsWith('.d.ts'),
  );
  const examples = files('examples', (path) => path.endsWith('/example.json'));
  return [...sources, ...examples, ...DOCUMENTS];
}

describe('the WebGL2 wording checks see a failure', () => {
  it('reports each phrase that calls a capability WebGPU only, and passes the host preference', () => {
    const text = [
      'a line with nothing to report',
      ' *  WebGPU only: the GLSL lowering is deferred',
      'An unavailable requirement refuses a WebGPU-only preference.',
      "webgl2: na('a render bundle has no WebGL2 form'),",
    ].join('\n');
    expect(phraseSites('x.ts', text)).toEqual([
      'x.ts:2: "WebGPU only"',
      'x.ts:4: "no WebGL2 form"',
    ]);
  });

  it('reports an n/a cell whose reason says not supported yet, on either target', () => {
    const row = COVERAGE_ROWS[0]!;
    const rows: Row[] = [
      { ...row, webgl2: na('not supported yet on the WebGL2 tier') },
      { ...row, webgpu: na('Not supported yet on any tier') },
      { ...row, webgl2: na('an API object, not a capability') },
    ];
    expect(notApplicableYet(rows)).toEqual([
      `${row.table} ${row.name} (webgl2): not supported yet on the WebGL2 tier`,
      `${row.table} ${row.name} (webgpu): Not supported yet on any tier`,
    ]);
  });

  it('reads the source files, the example manifests and the documents', () => {
    const paths = authorFacingTexts();
    expect(paths).toContain('src/core/ir/types/texture-types.ts');
    expect(paths).toContain('examples/gallery/kernel-push/example.json');
    expect(paths).toContain('docs/capability-coverage.md');
    expect(paths.some((path) => path.endsWith('.test.ts'))).toBe(false);
  });
});

describe('a capability TypeShade does not provide on WebGL2 yet is "not supported yet" (OD-11)', () => {
  it('no author-facing text calls a capability WebGPU only', () => {
    const sites = authorFacingTexts().flatMap((path) =>
      phraseSites(relative(ROOT, join(ROOT, path)), readFileSync(join(ROOT, path), 'utf8')),
    );
    expect(
      sites,
      'Each site is `path:line: "phrase"` and calls a capability WebGPU only (docs/owner-decisions.md, ' +
        'OD-11). Rewrite the sentence at each site: write "not supported yet on the WebGL2 tier" ' +
        'and cite the rule or the issue.',
    ).toEqual([]);
  });

  it('no n/a cell of the coverage table says not supported yet: such a cell is a gap (Rule 11.18)', () => {
    expect(
      notApplicableYet(COVERAGE_ROWS),
      'Each cell is n/a with a reason that says "not supported yet" (Rule 11.18; ' +
        'docs/owner-decisions.md, OD-11). Make the cell gap(group, note, issue) in ' +
        'src/core/coverage/, then run `bun run bake:capability-coverage`.',
    ).toEqual([]);
  });
});
