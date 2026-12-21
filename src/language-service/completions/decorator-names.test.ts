import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';
import { DECORATOR_NAMES } from './decorator-names.js';

const KERNEL = `"use typeshade";
@workgroup_size([64])
export function scale(xs: array<f32>): void {
  for (let i = 0; i < xs.length; i++) xs[i] = xs[i] * 2;
}
`;

function completionsAfter(source: string, cursor: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('k.ts', source);
  const offset = source.indexOf(cursor) + cursor.length;
  return service.getCompletions('k.ts', service.positionAt('k.ts', offset));
}

describe('the names offered after @', () => {
  it('offers @workgroup_size in the order of the compiler lists', () => {
    const source = '"use typeshade";\n@\nexport function f(): f32 {\n  return 1\n}\n';
    expect(completionsAfter(source, '@').map((i) => i.label)).toEqual([
      '@vertex',
      '@fragment',
      '@compute',
      '@workgroup_size',
      '@builtin',
      '@location',
      '@interpolate',
      '@invariant',
      '@blend_src',
    ]);
  });

  it('documents @workgroup_size as the hover does', () => {
    const source = '"use typeshade";\n@work\nexport function f(): f32 {\n  return 1\n}\n';
    const item = completionsAfter(source, '@work').find((i) => i.label === '@workgroup_size');
    expect(item?.documentation).toBeTruthy();
    expect(bothTake(KERNEL).hover('workgroup_size')).toContain(item?.documentation);
  });

  it.each(DECORATOR_NAMES)('@%s is a decorator that compile() and the editor know', (name) => {
    const halves = bothHalves(`"use typeshade";\n@${name}\nconst x = 1\n`);
    expect(halves.compiler.join('\n')).not.toContain('Unknown attribute');
    expect(halves.editor.join('\n')).not.toContain('Unknown attribute');
  });
});
