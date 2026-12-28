import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const program = (binding: string) =>
  `"use typeshade";\nconst u = ${binding}\n` +
  '@fragment\nexport function f(): location<0, vec4> { return u }\n';

function shownAt(source: string, needle: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('/a.shade.ts', source);
  const hover = service.positionAt('/a.shade.ts', source.indexOf(needle));
  const inside = service.positionAt('/a.shade.ts', source.indexOf(needle) + needle.length);
  return {
    hover: service.getHover('/a.shade.ts', hover)?.contents.split('\n')[1],
    signature: service.getSignatureHelp('/a.shade.ts', inside)?.signatures.map((s) => s.label),
  };
}

describe('a binding call shows an i32 for the group and the binding', () => {
  it.each([
    ['uniform<vec4>(2)', '(slot: i32, binding?: i32)'],
    ['uniform<vec4>(1, 2)', '(slot: i32, binding: i32)'],
    [
      'uniform<vec4>({ group: 1, binding: 2 })',
      '(slot: { group: i32; binding: i32; }, binding?: i32)',
    ],
  ])('%s', (binding, parameters) => {
    const source = program(binding);
    bothTake(source);
    const shown = shownAt(source, 'uniform<vec4>(');
    const line = `uniform<vec4>${parameters}: vec4`;
    expect(shown.hover).toBe(`function ${line}`);
    expect(shown.signature).toEqual([line]);
  });

  it('refuses a slot that is not a whole-number literal, in both halves', () => {
    bothRefuse(
      program('uniform<vec4>(1.5)'),
      'TS8028',
      'The binding of "u" must be a whole-number literal from 0 to 2147483647, the largest i32. Write "const u = uniform<vec4>()".',
    );
  });
});
