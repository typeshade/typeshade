// ═══ CHANGELOG.md's version headings say what each release promised (Rule 13.9) ═══
//
// Rule 13.9: an official release follows Semantic Versioning 2.0.0, and before 1.0.0 the minor
// is the breaking position. The CHANGELOG is where that is readable, so this test holds its
// headings to it:
//
//   - the first version heading is `## [Unreleased]`, and every other is `## [X.Y.Z] - YYYY-MM-DD`;
//   - released versions descend, each strictly below the one above it;
//   - a released version whose section has a `### Changed` or `### Removed` entry (the two
//     Keep a Changelog headings a breaking entry is filed under) bumps the breaking position
//     over the version below it: the minor before 1.0.0, the major from 1.0.0.
//
// What counts as breaking is review's to judge; this test holds the number to what the entries
// say. The check runs over synthetic changelogs first, so a reader that saw no headings cannot
// pass (AGENTS.md#gate-discipline, "prove the instrument").
//
// Verifies: Rule 13.9 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../scripts/doc-refs.js';

type Version = readonly [number, number, number];

interface Release {
  readonly line: number;
  readonly version: Version | 'unreleased';
  readonly breaking: boolean;
}

const RELEASED = /^## \[(\d+)\.(\d+)\.(\d+)\] - \d{4}-\d{2}-\d{2}$/;

/** The `## ` headings of a changelog, each with whether its section files a breaking entry. */
function releases(text: string): { releases: Release[]; problems: string[] } {
  const out: { line: number; version: Version | 'unreleased'; breaking: boolean }[] = [];
  const problems: string[] = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd();
    if (line.startsWith('## ')) {
      const m = RELEASED.exec(line);
      if (line === '## [Unreleased]')
        out.push({ line: i + 1, version: 'unreleased', breaking: false });
      else if (m) out.push({ line: i + 1, version: [+m[1]!, +m[2]!, +m[3]!], breaking: false });
      else
        problems.push(
          `line ${i + 1}: "${line}" is neither ## [Unreleased] nor ## [X.Y.Z] - YYYY-MM-DD`,
        );
    } else if (/^### (Changed|Removed)\b/.test(line) && out.length > 0) {
      out[out.length - 1]!.breaking = true;
    }
  });
  return { releases: out, problems };
}

const cmp = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const show = (v: Version) => v.join('.');

/** Everything wrong with a changelog's headings under Rule 13.9. */
function check(text: string): string[] {
  const { releases: rs, problems } = releases(text);
  if (rs.length === 0) return [...problems, 'no version heading at all'];
  if (rs[0]!.version !== 'unreleased')
    problems.push(`line ${rs[0]!.line}: the first version heading is not ## [Unreleased]`);
  rs.slice(1).forEach((r) => {
    if (r.version === 'unreleased') problems.push(`line ${r.line}: a second ## [Unreleased]`);
  });
  const released = rs.filter(
    (r): r is Release & { version: Version } => r.version !== 'unreleased',
  );
  released.forEach((r, i) => {
    const below = released[i + 1];
    if (below === undefined) return;
    if (cmp(r.version, below.version) <= 0)
      problems.push(
        `line ${r.line}: ${show(r.version)} is not above ${show(below.version)}, the release below it`,
      );
    else if (r.breaking) {
      const bumped =
        r.version[0] >= 1
          ? r.version[0] > below.version[0]
          : r.version[0] > below.version[0] || r.version[1] > below.version[1];
      if (!bumped)
        problems.push(
          `line ${r.line}: ${show(r.version)} files a ### Changed or ### Removed entry but does not bump the ` +
            `${r.version[0] >= 1 ? 'major' : 'minor'} over ${show(below.version)} (Rule 13.9)`,
        );
    }
  });
  return problems;
}

const ENTRY_LIMIT = 400;
const KINDS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];

function checkShape(text: string): string[] {
  const problems: string[] = [];
  let kind: string | undefined;
  let kinds = new Set<string>();
  let areas = new Set<string>();
  text.split('\n').forEach((line, i) => {
    const at = `line ${i + 1}`;
    if (line.startsWith('## ')) {
      kind = undefined;
      kinds = new Set();
    } else if (line.startsWith('### ')) {
      kind = line.slice(4).trimEnd();
      areas = new Set();
      if (!KINDS.includes(kind)) problems.push(`${at}: "${line}" is not a kind of change`);
      if (kinds.has(kind)) problems.push(`${at}: a second "${line}" in one version`);
      kinds.add(kind);
    } else if (kind === undefined || line.trim() === '') {
      return;
    } else if (line.startsWith('#### ')) {
      if (areas.has(line)) problems.push(`${at}: a second "${line}" below one ### heading`);
      areas.add(line);
    } else if (!line.startsWith('- ')) {
      problems.push(`${at}: an entry is one line, and its full text goes in docs/changelog/`);
    } else if (line.length > ENTRY_LIMIT) {
      problems.push(`${at}: an entry of ${line.length} characters, over ${ENTRY_LIMIT}`);
    }
  });
  return problems;
}

function checkFullText(text: string, read: (file: string) => string | undefined): string[] {
  return text
    .split('\n')
    .filter((line) => line === '## [Unreleased]' || RELEASED.test(line))
    .flatMap((heading) => {
      const name = /\[(.+?)\]/.exec(heading)![1]!.toLowerCase();
      const file = `docs/changelog/${name}.md`;
      const has = read(file)?.split('\n').includes(heading) ?? false;
      return has ? [] : [`${file} does not have the heading "${heading}"`];
    });
}

const doc = (...sections: string[]) => ['# Changelog', '', ...sections].join('\n');

describe('the changelog check sees a bad changelog (the instrument)', () => {
  it('refuses a changelog with no version heading', () => {
    expect(check('# Changelog\n\nNothing here.')).toEqual(['no version heading at all']);
  });

  it('refuses a released heading without its date, and a first heading that is not [Unreleased]', () => {
    expect(check(doc('## [0.1.0]', '### Added', '- x'))).toEqual([
      'line 3: "## [0.1.0]" is neither ## [Unreleased] nor ## [X.Y.Z] - YYYY-MM-DD',
      'no version heading at all',
    ]);
    expect(check(doc('## [0.1.0] - 2026-10-01'))).toEqual([
      'line 3: the first version heading is not ## [Unreleased]',
    ]);
  });

  it('refuses versions out of order', () => {
    expect(
      check(doc('## [Unreleased]', '## [0.1.0] - 2026-10-01', '## [0.2.0] - 2026-11-01')),
    ).toEqual(['line 4: 0.1.0 is not above 0.2.0, the release below it']);
  });

  it('refuses a 0.x patch that files a breaking entry, and a 1.x minor that does', () => {
    expect(
      check(
        doc(
          '## [Unreleased]',
          '## [0.2.1] - 2026-12-01',
          '### Changed',
          '- y',
          '## [0.2.0] - 2026-11-01',
        ),
      ),
    ).toEqual([
      'line 4: 0.2.1 files a ### Changed or ### Removed entry but does not bump the minor over 0.2.0 (Rule 13.9)',
    ]);
    expect(
      check(
        doc(
          '## [Unreleased]',
          '## [1.1.0] - 2027-02-01',
          '### Removed',
          '- z',
          '## [1.0.0] - 2027-01-01',
        ),
      ),
    ).toEqual([
      'line 4: 1.1.0 files a ### Changed or ### Removed entry but does not bump the major over 1.0.0 (Rule 13.9)',
    ]);
  });

  it('accepts what Rule 13.9 allows', () => {
    expect(
      check(
        doc(
          '## [Unreleased]',
          '### Changed',
          '- a break waiting for 0.3.0',
          '## [0.2.1] - 2026-12-01',
          '### Fixed',
          '- f',
          '## [0.2.0] - 2026-11-01',
          '### Changed',
          '- the flip',
          '## [0.1.0] - 2026-10-01',
          '### Changed',
          '- the first release has nothing below it',
        ),
      ),
    ).toEqual([]);
  });
});

describe('the shape check sees a long changelog (the instrument)', () => {
  const entry = `- ${'x'.repeat(ENTRY_LIMIT - 2)}`;

  it('refuses a long entry, a second line and a second paragraph', () => {
    expect(
      checkShape(doc('## [Unreleased]', '### Added', `${entry}x`, '- y', '  more', '', 'And.')),
    ).toEqual([
      'line 5: an entry of 401 characters, over 400',
      'line 7: an entry is one line, and its full text goes in docs/changelog/',
      'line 9: an entry is one line, and its full text goes in docs/changelog/',
    ]);
  });

  it('refuses a heading that a version has twice, and a kind that is not in the format', () => {
    expect(
      checkShape(
        doc(
          '## [Unreleased]',
          '### Added',
          '#### Tools',
          '#### Tools',
          '### Added',
          '### Performance',
        ),
      ),
    ).toEqual([
      'line 6: a second "#### Tools" below one ### heading',
      'line 7: a second "### Added" in one version',
      'line 8: "### Performance" is not a kind of change',
    ]);
  });

  it('refuses a version with no full text, or with the text of another version', () => {
    const dir = 'docs/changelog';
    const files: Record<string, string> = {
      [`${dir}/unreleased.md`]: '## [Unreleased]\n',
      [`${dir}/0.2.0.md`]: '## [Unreleased]\n',
    };
    expect(
      checkFullText(
        doc('## [Unreleased]', '## [0.2.0] - 2026-11-01', '## [0.1.0] - 2026-10-01'),
        (file) => files[file],
      ),
    ).toEqual([
      `${dir}/0.2.0.md does not have the heading "## [0.2.0] - 2026-11-01"`,
      `${dir}/0.1.0.md does not have the heading "## [0.1.0] - 2026-10-01"`,
    ]);
  });

  it('accepts one line for each entry, the same heading in two versions, and an introduction', () => {
    expect(
      checkShape(
        doc(
          '## [Unreleased]',
          '### Added',
          '#### Tools',
          entry,
          '### Fixed',
          '#### Tools',
          '- z',
          '## [0.1.0] - 2026-10-01',
          'The first release.',
          '### Added',
          '- a',
        ),
      ),
    ).toEqual([]);
  });
});

describe('CHANGELOG.md', () => {
  const text = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');

  it('opens with ## [Unreleased], dates every release, and bumps the breaking position (Rule 13.9)', () => {
    expect(releases(text).releases.length, 'the reader found no version heading').toBeGreaterThan(
      0,
    );
    expect(check(text)).toEqual([]);
  });

  it('has one short line for each entry, and the full text of each version', () => {
    expect(checkShape(text)).toEqual([]);
    expect(
      checkFullText(text, (file) =>
        existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), 'utf8') : undefined,
      ),
    ).toEqual([]);
  });
});
