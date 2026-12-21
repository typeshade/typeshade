import { Checker } from 'typescript/sync';
import { describe, expect, it, vi } from 'vitest';
import { createTypeshadeLanguageService } from './service.js';

const fence = (text: string): string => `\`\`\`ts\n${text}\n\`\`\``;

const URI = '/p/a.shade.ts';
const SOURCE = `"use typeshade";
export function f(a: f32, b: f32): f32 {
  const m = max(a, b);
  return m;
}
`;

const QUICK_INFO_READS = 1;

const memoizingGetter = Object.getOwnPropertyDescriptor(
  Checker.prototype,
  'getSymbolAtLocation',
)!.get!;

const hoverCounting = (needle: string): { queries: number; contents: string | undefined } => {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, SOURCE);
  service.getDiagnostics(URI);
  let reads = 0;
  const counting = function (this: Checker): Checker['getSymbolAtLocation'] {
    const method = memoizingGetter.call(this) as Checker['getSymbolAtLocation'];
    Reflect.deleteProperty(this, 'getSymbolAtLocation');
    return Object.assign((...args: Parameters<typeof method>) => {
      reads++;
      return method(...args);
    }, method) as Checker['getSymbolAtLocation'];
  };
  const spy = vi
    .spyOn(Checker.prototype as unknown as Record<string, unknown>, 'getSymbolAtLocation', 'get')
    .mockImplementation(counting as () => never);
  try {
    const contents = service.getHover(
      URI,
      service.positionAt(URI, SOURCE.indexOf(needle)),
    )?.contents;
    return { queries: reads - QUICK_INFO_READS, contents };
  } finally {
    spy.mockRestore();
    service.closeDocument(URI);
  }
};

describe('the definition queries of a hover', () => {
  it('asks none for an ambient name this file declares nothing of', () => {
    const { queries, contents } = hoverCounting('max');
    expect(queries).toBe(0);
    expect(contents).toContain('function max');
  });

  it('asks one for a name this file declares', () => {
    const { queries, contents } = hoverCounting('m = max');
    expect(queries).toBe(1);
    expect(contents).toBe(fence('const m: f32'));
  });
});
