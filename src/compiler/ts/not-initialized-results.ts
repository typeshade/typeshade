import type { ModuleDecl } from '../../core/ir/nodes.js';
import type { CompileResult } from './compile.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { unlessNotInitialized, type CompilerNotInitialized } from './program/not-initialized.js';
import type { CompileTsSourceResult } from './source-file.js';

const DEFAULT_FILE_NAME = 'typeshade-input.ts';

const emptyModule = (): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs: [],
  overrides: [],
  vars: [],
  enables: [],
});

export function notInitializedDiagnostic(
  error: CompilerNotInitialized,
  fileName: string | undefined,
): TsCompilerDiagnostic {
  return {
    message: error.message,
    fileName: fileName ?? DEFAULT_FILE_NAME,
    line: 1,
    character: 1,
    endLine: 1,
    endCharacter: 1,
    category: 'error',
    code: error.code,
    start: 0,
    length: 0,
  };
}

export function notInitializedCompile(
  error: CompilerNotInitialized,
  fileName: string | undefined,
): CompileResult {
  const diagnostic = notInitializedDiagnostic(error, fileName);
  return {
    diagnostics: [diagnostic],
    module: emptyModule(),
    wgsl: undefined,
    glsl: undefined,
    determinism: [],
    eval: (name) => {
      throw new Error(
        `Cannot evaluate "${name}": the module did not compile. ` +
          `${diagnostic.fileName}:1:1 ${diagnostic.code} ${diagnostic.message}`,
      );
    },
  };
}

export function sourceOrNotInitialized(
  fileName: string | undefined,
  compileIt: () => CompileTsSourceResult,
): CompileTsSourceResult {
  return unlessNotInitialized(compileIt, (error) => ({
    hasDirective: false,
    funcs: [],
    diagnostics: [notInitializedDiagnostic(error, fileName)],
    consts: [],
    bindings: [],
    structs: [],
    overrides: [],
    vars: [],
    enables: [],
    symbols: [],
    expressions: [],
  }));
}
