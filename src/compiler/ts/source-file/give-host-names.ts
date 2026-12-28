import { cycleMembers } from '../../../core/passes/recursion.js';
import type { ParsedSource } from '../program/compile-unit.js';
import { relatedSitesOf, renamedDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import type { ProgramCompile } from './program-types.js';
import { recordModuleFile } from '../../../core/host-module-file.js';
import { rewriteSpans } from './rewrite-spans.js';
import { allInlinedScopes, allScopedNames } from '../../../core/ir/scoped-names.js';

export function giveHostNamesToDiagnostics(
  diagnostics: TsCompilerDiagnostic[],
  programName: string,
  hostName: string,
): void {
  const named = (fileName: string): string => (fileName === programName ? hostName : fileName);
  diagnostics.forEach((d, at) => {
    const mentions =
      d.fileName === programName || relatedSitesOf(d).some((s) => s.fileName === programName);
    if (mentions) diagnostics[at] = renamedDiagnostic(d, named);
  });
}

export function giveHostNames(compiled: ProgramCompile, parsed: ParsedSource): void {
  recordModuleFile(compiled.result.externs, parsed.hostName);
  const programName = parsed.sourceFile.fileName;
  if (programName === parsed.hostName) return;
  const { result } = compiled;
  const diagnostics = result.diagnostics as TsCompilerDiagnostic[];
  giveHostNamesToDiagnostics(diagnostics, programName, parsed.hostName);
  rewriteSpans(
    [
      ...result.funcs,
      ...cycleMembers(result.funcs),
      ...allScopedNames(result.funcs),
      ...allInlinedScopes(result.funcs),
      ...result.consts,
      ...result.bindings,
      ...result.structs.map((s) => s.decl),
      ...result.overrides,
      ...result.vars,
    ],
    (span) => (span.file === programName ? { ...span, file: parsed.hostName } : span),
  );
}
