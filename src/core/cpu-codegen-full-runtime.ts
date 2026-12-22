import {
  createRuntimeOver,
  type CodegenRuntime,
  type CodegenRuntimeOptions,
} from './cpu-codegen-runtime.js';
import { BUILTINS, COMPONENTWISE } from './cpu-runtime/builtin-tables.js';

export type { CodegenRuntime };

export function createCodegenRuntime(opts?: CodegenRuntimeOptions): CodegenRuntime {
  return createRuntimeOver({ B: BUILTINS, L: COMPONENTWISE }, opts);
}

export function withFullTables(runtime: CodegenRuntime): CodegenRuntime {
  runtime.B = BUILTINS;
  runtime.L = COMPONENTWISE;
  return runtime;
}
