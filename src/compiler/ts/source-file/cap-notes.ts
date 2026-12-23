import type { SourceFile } from 'typescript/ast';
import type { CompileTsSourceResult } from '../source-file.js';
import { switchedOffCalls } from '../use-inference.js';

export function withCapNotes<C extends { readonly result: CompileTsSourceResult }>(
  compiled: C,
  sourceFile: SourceFile,
): C {
  const calls = [...switchedOffCalls(sourceFile)].map(([node, name]) => ({
    start: node.getStart(sourceFile),
    end: node.getEnd(),
    name,
  }));
  if (calls.length === 0) return compiled;
  const diagnostics = compiled.result.diagnostics.map((d) => {
    if (d.category !== 'error' || d.fileName !== sourceFile.fileName) return d;
    const call = calls.find((c) => c.start >= d.start && c.end <= d.start + d.length);
    if (call === undefined) return d;
    return {
      ...d,
      message:
        `${d.message} "${call.name}" returns the f32 the compiler chose: its result passes ` +
        `through more functions whose calls decide it than the compiler follows. Write its ` +
        `result type, for example "function ${call.name}(): u32".`,
    };
  });
  return { ...compiled, result: { ...compiled.result, diagnostics } };
}
