// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../both-halves.js';
import { KNOWN_DIFFERENCES, codesOf, isKnown } from './known.js';
import { MEMBERS } from './members.js';
import { BINDINGS, HOLDERS } from './places.js';
import { programsOf } from './plan.js';
import { programOf, type Site } from './programs.js';
import { differenceOf, matrixReader, type Difference, type Reading } from './readings.js';
import { USES } from './uses.js';

interface Named {
  readonly name: string;
}

const FIXED = 'If the halves agree now, remove the entry of this cause from known.ts.';
const DENSITY = 2;
const ROUNDS = Number(process.env['TYPESHADE_BINDING_MATRIX_ROUNDS'] ?? 1);

const read = matrixReader();
const readings: Reading[] = [];

const isTaken = (reading: Reading): boolean =>
  reading.compiler.length + reading.editor.length === 0;

function nameOf({ member, binding, holder, use }: Site): string {
  return `${member.name}, in ${binding.name}, as ${holder.name}: ${use.name}`;
}

function report([site]: readonly Site[], { compiler, editor }: Difference): string {
  return [
    nameOf(site!),
    ...compiler.map((line) => `  compile() alone reports ${line}`),
    ...editor.map((line) => `  the editor alone reports ${line}`),
    programOf([site!]).source,
  ].join('\n');
}

describe('compile() and the editor agree on a use of a value in a binding', () => {
  for (const member of MEMBERS) {
    it(member.name, () => {
      const found = Array.from({ length: ROUNDS }, (_, round) => round)
        .flatMap((round) => programsOf(member, round, DENSITY))
        .flatMap(read);
      readings.push(...found);
      const unknown = found.flatMap((reading) => {
        const difference = differenceOf(reading);
        if (difference === undefined || isKnown(reading.sites, difference)) return [];
        return [report(reading.sites, difference)];
      });
      expect(unknown).toEqual([]);
    });
  }
});

describe('a known difference is still there', () => {
  for (const { cause, issue, codes, examples } of KNOWN_DIFFERENCES) {
    it(issue === undefined ? cause : `${cause} (#${issue})`, () => {
      for (const sites of examples) {
        const reading = read(sites).find((one) => one.sites.includes(sites[0]!))!;
        const found = codesOf(differenceOf(reading) ?? { compiler: [], editor: [] });
        expect(found, `${FIXED}\n${programOf(sites).source}`).toEqual(codes);
      }
    });
  }
});

describe('the instrument', () => {
  it('has taken programs and refused programs', () => {
    const cells = (of: readonly Reading[]): number => of.flatMap((r) => r.sites).length;
    expect(cells(readings.filter(isTaken))).toBeGreaterThan(800);
    expect(cells(readings.filter((r) => r.compiler.length > 0))).toBeGreaterThan(150);
  });

  it('sees each member, binding, holder and use taken by both halves', () => {
    const taken = readings.filter(isTaken).flatMap((reading) => reading.sites);
    const missing = (all: readonly Named[], of: (site: Site) => Named): readonly string[] => {
      const seen = new Set(taken.map(of));
      return all.filter((one) => !seen.has(one)).map((one) => one.name);
    };
    expect(missing(MEMBERS, (site) => site.member)).toEqual([]);
    expect(missing(BINDINGS, (site) => site.binding)).toEqual(['override<T, 2.>']);
    expect(missing(HOLDERS, (site) => site.holder)).toEqual([]);
    expect(
      missing(
        USES.filter((use) => !use.rare),
        (site) => site.use,
      ),
    ).toEqual([]);
  });

  it('reads a cell in a program of many cells as it reads it alone', () => {
    const settled = readings.filter((reading) => differenceOf(reading) === undefined);
    const cells = settled.flatMap((r) => r.sites.map((site) => ({ site, taken: isTaken(r) })));
    for (const { site, taken } of cells.filter((_, i) => i % 60 === 0)) {
      const alone = bothHalves(programOf([site]).source);
      expect(alone.compiler.length === 0, nameOf(site)).toBe(taken);
      expect(alone.editor.length === 0, nameOf(site)).toBe(taken);
    }
  });
});
