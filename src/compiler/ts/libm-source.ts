import { externPartOf } from './host-functions/registry.js';
import type { ModuleDecl } from '../../core/ir/nodes.js';
import { compileTsSource } from './source-file.js';
import { withInternalOps } from './internal-ops.js';
import { emittedStructDecls } from './structs.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export interface LibmCompile {
  readonly module: ModuleDecl;
  readonly diagnostics: readonly TsCompilerDiagnostic[];
}

export function compileLibmSource(source: string, fileName: string): LibmCompile {
  const r = withInternalOps(() => compileTsSource(source, { fileName, emit: false }));
  return {
    module: {
      consts: [...r.consts],
      structs: emittedStructDecls(r.structs),
      bindings: [...r.bindings],
      funcs: [...r.funcs],
      ...externPartOf(r),
    },
    diagnostics: r.diagnostics,
  };
}
