import { expect } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { reflect } from '../core/reflect.js';
import { createTypeshadeLanguageService } from './service.js';

export const compiled = (source: string) => compile(source, { fileName: 'file:///a.shade.ts' });

export const codesOf = (source: string): string[] =>
  compiled(source).diagnostics.map((d) => String(d.code));

export const hover = (source: string, needle: string, skip = 0): string => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', source);
  const at = source.indexOf(needle);
  expect(at, `"${needle}" is in the source`).toBeGreaterThanOrEqual(0);
  const before = source.slice(0, at + skip).split('\n');
  const h = service.getHover('a.ts', {
    line: before.length - 1,
    character: before[before.length - 1]!.length,
  });
  return h?.contents ?? '';
};

export const bare = (signature: string): string => `\`\`\`ts\n${signature}\n\`\`\``;

export const withLine = (signature: string, line: string): string =>
  `${bare(signature)}\n\n${line}`;

export const reflected = (
  source: string,
  entry: string,
  side: 'inputs' | 'outputs',
  name: string,
): number | undefined => {
  const info = reflect(compiled(source).module).entries.find((e) => e.name === entry);
  expect(info, `entry "${entry}"`).toBeDefined();
  const field = info!.io[side].find((f) => f.name === name);
  expect(field, `${side} "${name}" of "${entry}"`).toBeDefined();
  return field!.location;
};
