import { patternsToRead } from '../patterns/by-parts.js';
import type { ParsedSource } from '../program/compile-unit.js';
import { isLinkedSource } from '../written-context.js';
import type { ProgramCompile, ProgramOptions } from './program-types.js';

export function readingByParts(
  parsed: ParsedSource,
  options: ProgramOptions,
  compileOnce: (options: ProgramOptions) => ProgramCompile,
): ProgramCompile {
  const compiled = compileOnce(options);
  const { sourceFile } = parsed;
  if (compiled.linked !== undefined || isLinkedSource(sourceFile)) return compiled;
  const byParts = patternsToRead(sourceFile, compiled.result.diagnostics, {
    originOf: (start) => ({ fileName: parsed.hostName, start }),
    spansOf: (decl) => [{ start: decl.getStart(), end: decl.end }],
    read: options.byParts ?? new Set(),
  });
  return byParts.size === 0 ? compiled : compileOnce({ ...options, byParts });
}
