// Verifies: Rule 12.7

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { TYPE_DOCS } from '../docs.js';
import { createTypeshadeLanguageService } from '../service.js';

const URI = 'a.shade.ts';

function completionsAt(source: string, needle: string, shift: number) {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, source);
  return service.getCompletions(
    URI,
    service.positionAt(URI, source.indexOf(needle) + needle.length + shift),
  );
}

describe('the detail of a completion entry', () => {
  it('gives a local or a parameter named like a builtin no detail of the builtin', () => {
    const source = `"use typeshade";
export function f(distance: f32, step: f32): f32 {
  const ceil = distance * step;
  return ceil;
}
`;
    bothTake(source);
    const items = completionsAt(source, '  return ', 0);
    for (const label of ['distance', 'step', 'ceil']) {
      const item = items.find((i) => i.label === label)!;
      expect(item, label).toBeDefined();
      expect(item.detail, label).toBeUndefined();
      expect(item.documentation, label).toBeUndefined();
    }
    expect(items.find((i) => i.label === 'max')?.detail).toMatch(/^function max\(/);
  });

  it('gives the class name of a heritage clause the type documentation only', () => {
    const source = `"use typeshade";
class SdfShape {
  r: f32 = 1.;
}
export class SdfBox extends SdfShape {
  s: f32 = 2.;
}
`;
    bothTake(source);
    const items = completionsAt(source, 'extends SdfShape', 0);
    const detailed = items.filter((i) => i.detail !== undefined);
    expect(detailed.length).toBeGreaterThan(0);
    for (const item of detailed) {
      expect(Object.hasOwn(TYPE_DOCS, item.label), item.label).toBe(true);
      expect(item.detail).toBe(`type ${item.label}`);
    }
    expect(items.find((i) => i.label === 'max')?.detail).toBeUndefined();
  });
});
