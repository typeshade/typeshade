import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bothHalves } from './testing/both-halves.js';
import { GAP_PROBES, probeSource } from './testing/gap-register-probes.js';

interface BaselineRow {
  readonly status: 'open' | 'closed' | 'stands' | 'accepted';
  readonly compiler?: readonly string[];
  readonly editor?: readonly string[];
  readonly unprobed?: string;
}

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const BASELINE = JSON.parse(read('../scripts/gap-register-baseline.json')) as Record<
  string,
  BaselineRow
>;

const REGISTER_ROWS = read('../docs/gap-register.md')
  .split('\n')
  .flatMap((line) => {
    const id = /^\| ([GBA]-\d+) /.exec(line)?.[1];
    if (id === undefined) return [];
    const status = id.startsWith('A')
      ? 'stands'
      : id.startsWith('G') && /Closed by (?:change \d+|#\d+)/.test(line)
        ? 'closed'
        : 'open';
    return [[id, status] as const];
  });

const codes = (lines: readonly string[]) => [...new Set(lines.map((l) => l.split(':')[0]!))].sort();

describe('the gap register ratchet (docs/gap-register.md section 7, OD-12)', () => {
  it('lists each row of the register, and only those rows, with the status the register gives it', () => {
    const baselineRows = Object.entries(BASELINE).filter(([, row]) => row.status !== 'accepted');
    const byId = (a: readonly [string, string], b: readonly [string, string]) =>
      a[0].localeCompare(b[0]);
    expect(baselineRows.map(([id, row]) => [id, row.status] as const).sort(byId)).toEqual(
      [...REGISTER_ROWS].sort(byId),
    );
  });

  it('probes each row, or states why it cannot', () => {
    const probed = new Set(GAP_PROBES.map((probe) => probe.id));
    for (const [id, row] of Object.entries(BASELINE)) {
      if (row.unprobed !== undefined) {
        expect(probed.has(id), `${id} is unprobed and probed`).toBe(false);
        expect(row.status).toBe('open');
      } else {
        expect(probed.has(id), `${id} has no probe in src/testing/gap-register-probes.ts`).toBe(
          true,
        );
      }
    }
    for (const probe of GAP_PROBES) {
      expect(BASELINE[probe.id], `${probe.id} is not in the baseline`).toBeDefined();
    }
  });

  describe.each(GAP_PROBES)('$id', (probe) => {
    const expected = BASELINE[probe.id]!;
    it(`reads as ${expected.status} in both halves`, () => {
      const halves = bothHalves(probeSource(probe));
      const observed = { compiler: codes(halves.compiler), editor: codes(halves.editor) };
      if (expected.status === 'accepted' || expected.status === 'closed') {
        expect(
          observed,
          `${probe.id} is ${expected.status}: both halves take it. A refusal now is a regression (OD-12).`,
        ).toEqual({ compiler: [], editor: [] });
        return;
      }
      expect(
        observed.compiler.length + observed.editor.length,
        `${probe.id} is now accepted by both halves. Close its row in docs/gap-register.md, set its status to "closed" in scripts/gap-register-baseline.json, and add a bothTake test beside the fix.`,
      ).toBeGreaterThan(0);
      expect(
        observed,
        `${probe.id} is refused differently from the baseline. A new refusal of a form TypeScript accepts needs a row in docs/gap-register.md citing OD-12.`,
      ).toEqual({ compiler: expected.compiler, editor: expected.editor });
    });
  });
});
