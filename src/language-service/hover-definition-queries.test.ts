import { Symbol as CheckerSymbol } from 'typescript/sync';
import { describe, expect, it, vi } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';

const fence = (text: string): string => `\`\`\`ts\n${text}\n\`\`\``;

const URI = '/p/a.shade.ts';
const SOURCE = `"use typeshade";
export function f(a: f32, b: f32): f32 {
  const m = max(a, b);
  return m;
}
`;

const READS_OF_THE_QUICK_INFO = 1;

const hoverCounting = (needle: string): { queries: number; contents: string | undefined } => {
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, SOURCE);
  service.getDiagnostics(URI);
  const reads = vi.spyOn(CheckerSymbol.prototype, 'declarations', 'get');
  try {
    const contents = service.getHover(
      URI,
      service.positionAt(URI, SOURCE.indexOf(needle)),
    )?.contents;
    return { queries: reads.mock.calls.length - READS_OF_THE_QUICK_INFO, contents };
  } finally {
    reads.mockRestore();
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
