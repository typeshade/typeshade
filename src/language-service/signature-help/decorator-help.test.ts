import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const URI = 'a.shade.ts';

function helpAt(source: string, needle: string) {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, source);
  const offset = source.indexOf(needle);
  if (offset < 0) throw new Error(`"${needle}" is not in the source`);
  return service.getSignatureHelp(URI, service.positionAt(URI, offset + needle.length));
}

const labelsAt = (source: string, needle: string): readonly string[] | undefined =>
  helpAt(source, needle)?.signatures.map((s) => s.label);

describe('signature help at an attribute written as a call', () => {
  const entry = `"use typeshade";
@compute([8]) export function main(): void {}
`;
  const kernel = `"use typeshade";
@workgroup_size([4]) export function scale(xs: array<f32>): void {
  for (let i = 0; i < xs.length; i++) xs[i] = xs[i] * 2.;
}
`;

  it('shows the call form of the attribute with its parameter names only', () => {
    bothTake(entry);
    const help = helpAt(entry, '@compute([');
    expect(help?.signatures.map((s) => s.label)).toEqual(['@compute(workgroupSize)']);
    expect(help?.signatures[0]!.parameters).toEqual([
      {
        label: 'workgroupSize',
        documentation: 'The workgroup size: one to three extents, as in `[64]` or `[8, 8]`.',
      },
    ]);
  });

  it('shows the documentation of the hover of the attribute', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(URI, entry);
    const hover = service.getHover(URI, service.positionAt(URI, entry.indexOf('compute')));
    expect(hover?.contents).toBe(
      `\`\`\`ts\n@compute\n\`\`\`\n\n${helpAt(entry, '@compute([')!.signatures[0]!.documentation!}`,
    );
  });

  it.each([
    [kernel, '@workgroup_size([', '@workgroup_size(size)'],
    ['class V { @builtin("position") p!: vec4 }', '@builtin(', '@builtin(name)'],
    ['class V { @location(0) a!: vec4 }', '@location(', '@location(n)'],
    [
      'class V { @interpolate("flat", "either") a!: vec4 }',
      '@interpolate("flat", ',
      '@interpolate(type, sampling?)',
    ],
    ['class V { @blend_src(0) a!: vec4 }', '@blend_src(', '@blend_src(n)'],
  ])('shows no type that an author cannot write at %#', (body, needle, label) => {
    const source = body.startsWith('"') ? body : `"use typeshade";\n${body}\n`;
    expect(labelsAt(source, needle)).toEqual([label]);
  });

  it('reads the parameter the cursor is in', () => {
    const source = '"use typeshade";\nclass V { @interpolate("flat", "either") a!: vec4 }\n';
    expect(helpAt(source, '@interpolate("flat", ')?.activeParameter).toBe(1);
  });

  it.each([
    ['@vertex() export function vs(): vec4 { return vec4(1.); }', '@vertex('],
    ['@fragment() export function fs(): vec4 { return vec4(1.); }', '@fragment('],
    ['class V { @invariant() @builtin("position") p!: vec4 }', '@invariant('],
  ])('shows nothing where the attribute has no call form at %#', (body, needle) => {
    expect(labelsAt(`"use typeshade";\n${body}\n`, needle)).toBeUndefined();
  });

  it('shows the call form before an argument is written', () => {
    const source = '"use typeshade";\n@compute() export function main(): void {}\n';
    expect(labelsAt(source, '@compute(')).toEqual(['@compute(workgroupSize)']);
  });

  it('keeps the signature of a decorator that the author declares under the same name', () => {
    const source = `"use typeshade";
export function compute(size: f32) { return (t: unknown) => t; }
class V { @compute(1) a!: f32; }
`;
    expect(labelsAt(source, '@compute(')?.[0]).toStartWith('compute(size: f32)');
  });
});
