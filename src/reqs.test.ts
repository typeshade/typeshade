// ═══ The traceability tree under reqs/ is the design rules as they are written, and every link holds ═══
//
// `scripts/reqs-sync.ts` derives reqs/ from docs/language-design.md and the surface document;
// Doorstop (CI's traceability job, and the commit hook when it is installed) checks fingerprints,
// suspect links and the references it can see. This file is the half that needs no Python:
//
//   1. reqs/ is not stale: a rule edited in the Markdown without `bun run reqs:sync` fails here,
//      before Doorstop ever sees the old text and calls it reviewed.
//   2. Every verifying file of every rule still names the rule, including the ones Doorstop
//      cannot see (`doorstopSees`): the same keyword search Doorstop runs, over all of them.
//
// SANITY FIRST (AGENTS.md#gate-discipline): the parser is asserted to have seen every
// `**Rule N.M.**` paragraph the document has, and a floor of surface sections and references,
// so a parser that silently stopped matching cannot pass the checks below on an empty tree.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { ROOT } from '../scripts/doc-refs.js';
import {
  appendixB,
  buildRules,
  buildSurface,
  doorstopSees,
  parseFront,
  ruleBlocks,
  ruleUid,
  stale,
  surfUid,
  verifyTags,
} from '../scripts/reqs-sync.js';

const design = readFileSync(join(ROOT, 'docs/language-design.md'), 'utf8');

describe('sanity: the tree reads the whole document', () => {
  it('parses every rule paragraph the document has', () => {
    const declared = [...design.matchAll(/^\*\*Rule (\d+\.\d+)\.\*\*/gm)].map((m) => m[1]);
    expect(declared.length).toBeGreaterThanOrEqual(90);
    expect(ruleBlocks(design).map(([n]) => n)).toEqual(declared);
  });

  it('keeps each rule whole, through its Rationale, Derives from and Enforced by', () => {
    // Rule 8.22 has a list of its own (R1 to R6) and a paragraph after it. The reader ended a
    // rule at the first plain line after any bullet, which cut 8.22 before its three parts and
    // wrote an item the site's reader refuses; the item was then repaired by hand.
    for (const [n, lines] of ruleBlocks(design)) {
      const parts = lines
        .map((l) => /^- (Rationale|Derives from|Enforced by):/.exec(l)?.[1])
        .filter(Boolean);
      expect(parts, `Rule ${n}`).toEqual(['Rationale', 'Derives from', 'Enforced by']);
    }
  });

  it('finds verifying files for most rules, and surface sections for many', () => {
    const rules = buildRules();
    expect(rules.filter((r) => r.verification === 'test').length).toBeGreaterThanOrEqual(80);
    expect(rules.flatMap((r) => [...r.references, ...r.evidence]).length).toBeGreaterThanOrEqual(
      130,
    );
    expect(buildSurface(rules).length).toBeGreaterThanOrEqual(20);
    expect(appendixB(design).size).toBeGreaterThanOrEqual(1);
  });

  it('numbers items so a rule and a section keep their UID', () => {
    expect(ruleUid('2.1')).toBe('RULE-0201');
    expect(ruleUid('8.12')).toBe('RULE-0812');
    expect(surfUid(13)).toBe('SURF-013');
  });

  it('reads the front matter Doorstop writes', () => {
    expect(
      parseFront(
        [
          'active: true',
          "level: '8.10'",
          'links:',
          '- RULE-0501: fX2q=',
          '- RULE-0502: null',
          'references:',
          "- keyword: 'Rule 1.1'",
          '  path: scripts/compile-gate.ts',
          '  type: file',
          'evidence:',
          '- .github/workflows/ci.yml',
          "ref: ''",
        ].join('\n'),
      ),
    ).toEqual({
      active: true,
      level: '8.10',
      links: [{ 'RULE-0501': 'fX2q=' }, { 'RULE-0502': null }],
      references: [{ keyword: 'Rule 1.1', path: 'scripts/compile-gate.ts', type: 'file' }],
      evidence: ['.github/workflows/ci.yml'],
      ref: '',
    });
  });

  it('reads a tag that wraps onto the next comment line', () => {
    expect(verifyTags(['examples/shade-examples.test.ts']).get('11.4')).toEqual(
      new Set(['examples/shade-examples.test.ts']),
    );
  });

  it('models what Doorstop can see', () => {
    expect(doorstopSees('src/core/emit.ts')).toBe(true);
    expect(doorstopSees('.github/workflows/ci.yml')).toBe(false);
    // `.gitignore` has `coverage/`, which Doorstop reads as `*coverage*`.
    expect(doorstopSees('src/core/intrinsic-coverage.test.ts')).toBe(false);
  });

  it('classifies native Windows paths the same as repository paths', () => {
    // Known visible and invisible probes prove separator conversion does not hide everything.
    for (const [path, visible] of [
      ['src/core/emit.ts', true],
      ['.github/workflows/ci.yml', false],
      ['src/.hidden/test.ts', false],
      ['src/core/intrinsic-coverage.test.ts', false],
    ] as const) {
      expect(doorstopSees(path), path).toBe(visible);
      expect(doorstopSees(path.replace(/\//g, '\\')), path).toBe(visible);
    }
  });
});

describe('reqs/ follows the Markdown', () => {
  it('is not stale', () => {
    expect(
      stale(),
      'Run `bun run reqs:sync`, then `python scripts/doorstop-check.py -C` and review what it flags (reqs/README.md).',
    ).toEqual([]);
  });

  it('every verifying file still names the rule it verifies', () => {
    const broken: string[] = [];
    for (const r of buildRules()) {
      const keyword = new RegExp(`(\\b|\\W)Rule ${r.number.replace('.', '\\.')}(\\b|\\W)`);
      for (const f of [...r.references, ...r.evidence]) {
        if (!keyword.test(readFileSync(join(ROOT, f), 'utf8')))
          broken.push(`Rule ${r.number}: ${f}`);
      }
    }
    expect(broken).toEqual([]);
  });
});
