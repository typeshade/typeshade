import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../service.js';

const SOURCE =
  '"use typeshade";\n' +
  'class Light {\n' +
  '  power: f32\n' +
  '}\n' +
  'declare const lights: storage<array<Light>>\n' +
  'const K = 2.\n' +
  'let gain = 1.\n' +
  'function scale(x: f32): f32 {\n' +
  '  return x * K\n' +
  '}\n' +
  '@compute\n' +
  'export function cs(@builtin("global_invocation_id") id: u32) {\n' +
  '  lights[id].power = scale(gain)\n' +
  '}\n';

const service = createTypeshadeLanguageService();
service.openDocument('/a.shade.ts', SOURCE);
const symbols = service.getDocumentSymbols('/a.shade.ts');
const byName = new Map(symbols.map((symbol) => [symbol.name, symbol]));

describe('getDocumentSymbols', () => {
  it('lists the top-level declarations in source order', () => {
    expect(symbols.map((symbol) => symbol.name)).toEqual([
      'Light',
      'lights',
      'K',
      'gain',
      'scale',
      'cs',
    ]);
  });

  it('classes each declaration by what the compiler made of it', () => {
    expect([...byName.values()].map((symbol) => symbol.kind)).toEqual([
      'struct',
      'resource',
      'constant',
      'variable',
      'function',
      'entry',
    ]);
    expect(byName.get('cs')?.detail).toBe('compute');
    expect(byName.get('scale')?.detail).toBeUndefined();
  });

  it('puts the selection range on the name and the range on the whole declaration', () => {
    const scale = byName.get('scale')!;
    const start = service.offsetAt('/a.shade.ts', scale.range.start);
    const selected = service.offsetAt('/a.shade.ts', scale.selectionRange.start);
    expect(SOURCE.slice(start, start + 'function scale'.length)).toBe('function scale');
    expect(SOURCE.slice(selected, selected + 'scale'.length)).toBe('scale');
    expect(service.offsetAt('/a.shade.ts', scale.range.end)).toBe(
      SOURCE.indexOf('}\n@compute') + 1,
    );
  });

  it('lists fields and parameters as children', () => {
    expect(byName.get('Light')?.children?.map((child) => [child.name, child.kind])).toEqual([
      ['power', 'field'],
    ]);
    expect(byName.get('cs')?.children?.map((child) => [child.name, child.kind])).toEqual([
      ['id', 'parameter'],
    ]);
    expect(byName.get('K')?.children).toBeUndefined();
  });

  it('answers nothing for a document that is not open', () => {
    expect(service.getDocumentSymbols('/missing.shade.ts')).toEqual([]);
  });
});
