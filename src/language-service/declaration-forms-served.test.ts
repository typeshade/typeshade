// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { formsServed, reachedByPrograms } from '../testing/ambient-form-map.js';
import { ROWS_FIRST } from './ambient-parity-rows-first.js';
import { ROWS_SECOND } from './ambient-parity-rows-second.js';
import {
  declarationFamily,
  docOfDeclaration,
  functionDeclarations,
} from '../testing/ambient-function-docs.js';
import { isAddedByTypeShade, remarksOfForms } from './docs/spec-remarks/index.js';

const flat = (text: string | undefined): string | undefined => text?.replace(/\s+/g, ' ').trim();

describe('the forms that each declaration serves', () => {
  const served = formsServed();

  it('reads the witnesses of the rows of core.def, so the checks below are not vacuous', () => {
    expect(served.size).toBeGreaterThan(100);
    const forms = new Set([...served.values()].flatMap((s) => [...s.rows.keys()]));
    expect(forms.size).toBeGreaterThan(150);
  });

  it('gives each declaration the text of every form it serves', () => {
    const wrong: string[] = [];
    for (const { node, rows } of served.values()) {
      const doc = docOfDeclaration(node);
      const types = node.parameters.map((p) => p.type?.getText() ?? '');
      const names = node.parameters.map((p) => p.name.getText());
      const verdict = isAddedByTypeShade(doc.name, types)
        ? { kind: 'none' as const }
        : remarksOfForms([...rows.values()].map((row) => ({ row, names })));
      const expected = verdict.kind === 'text' ? verdict.text : undefined;
      if (flat(doc.remarks) !== flat(expected))
        wrong.push(`${doc.name}(${types.join(', ')}) serves ${[...rows.keys()].join(' | ')}`);
    }
    expect(wrong).toEqual([]);
  });

  it('counts the declarations that serve more than one form', () => {
    const several = [...served.values()].filter((s) => s.rows.size > 1);
    expect(several.map((s) => s.node.name!.text)).toEqual(['bool', 'f32', 'i32', 'u32']);
  });

  it('lists the declarations that no witness and no accepted parity row reaches', () => {
    const reached = new Set([...served.values()].map((s) => s.node.getStart()));
    const byParity = reachedByPrograms(
      [...ROWS_FIRST, ...ROWS_SECOND].filter((r) => r[2] === 'accept').map((r) => r[1]),
    );
    const all = functionDeclarations();
    const unreached = all.filter((d) => !reached.has(d.getStart()) && !byParity.has(d.getStart()));
    const byFamily = new Map<string, number>();
    for (const d of unreached) {
      const family = declarationFamily(d.name!.text);
      byFamily.set(family, (byFamily.get(family) ?? 0) + 1);
    }
    expect({
      witnessed: reached.size,
      parity: byParity.size,
      all: all.length,
      unreached: Object.fromEntries([...byFamily].sort()),
    }).toEqual({
      witnessed: 276,
      parity: 30,
      all: 752,
      unreached: {
        constructor: 257,
        extension: 10,
        packing: 16,
        'specification builtin': 124,
        texture: 62,
      },
    });
  });
});
