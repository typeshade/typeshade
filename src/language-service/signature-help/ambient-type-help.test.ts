import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const SOURCE =
  '"use typeshade";\n' +
  'declare const d: storage<array<f32>>;\n' +
  'declare const u: group<1, uniform<vec4>>;\n' +
  'let w: workgroup<array<f32, 4>>\n' +
  'let at: array<atomic<u32>, 2>\n' +
  '@fragment\n' +
  'export function fs(p: builtin<"position">): location<0, vec4> {\n' +
  '  return vec4(d[0], u.x, p.x, 1.)\n' +
  '}\n';

function helpAt(source: string, needle: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument('/a.shade.ts', source);
  const position = service.positionAt('/a.shade.ts', source.indexOf(needle) + needle.length);
  return service.getSignatureHelp('/a.shade.ts', position);
}

describe('signature help in the type arguments of a library generic', () => {
  it.each([
    ['storage<', 'storage<T, A = "read_write">'],
    ['uniform<', 'uniform<T>'],
    ['group<', 'group<G, T>'],
    ['location<', 'location<I, T, O?>'],
    ['builtin<', 'builtin<N, T?, O?>'],
    ['array<', 'array<T, N?>'],
  ])('shows the parameters of %s', (needle, label) => {
    const [signature] = helpAt(SOURCE, needle)!.signatures;
    expect(signature!.label).toBe(label);
    expect(signature!.label).not.toMatch(/extends|ReadView|readonly/);
  });

  it('says what each argument is', () => {
    const [signature] = helpAt(SOURCE, 'location<')!.signatures;
    expect(signature!.parameters.map((p) => p.documentation)).toEqual([
      'The location number, a literal: `0`, `1`, ….',
      'The type of the input or output.',
      'The options, each optional: `invariant`, `interpolate`, `blend_src`.',
    ]);
  });

  it('shows the same form inside the type arguments of a binding call', () => {
    const source =
      '"use typeshade";\nconst s = storage<array<f32>>(0)\n' +
      '@compute([1])\nexport function f() { s[0] = 1. }\n';
    bothTake(source);
    expect(helpAt(source, 'storage<')!.signatures.map((s) => s.label)).toEqual([
      'storage<T, A = "read_write">',
    ]);
  });
});
