import type { ParsedSource } from '../program/compile-unit.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { ProgramCompile } from './program-types.js';
import { rewriteSpans } from './rewrite-spans.js';

export function giveHostNamesToDiagnostics(
  diagnostics: TsCompilerDiagnostic[],
  programName: string,
  hostName: string,
): void {
  diagnostics.forEach((d, at) => {
    if (d.fileName === programName) diagnostics[at] = { ...d, fileName: hostName };
  });
}

export function giveHostNames(compiled: ProgramCompile, parsed: ParsedSource): void {
  const programName = parsed.sourceFile.fileName;
  if (programName === parsed.hostName) return;
  const { result } = compiled;
  const diagnostics = result.diagnostics as TsCompilerDiagnostic[];
  giveHostNamesToDiagnostics(diagnostics, programName, parsed.hostName);
  rewriteSpans(
    [
      ...result.funcs,
      ...result.consts,
      ...result.bindings,
      ...result.structs.map((s) => s.decl),
      ...result.overrides,
      ...result.vars,
    ],
    (span) => (span.file === programName ? { ...span, file: parsed.hostName } : span),
  );
}
