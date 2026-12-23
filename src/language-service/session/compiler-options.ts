import { ScriptTarget } from 'typescript/ast';
import { JsxEmit, ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { RawCompilerOptions } from 'typescript/sync';

export const TYPESHADE_COMPILER_OPTIONS: RawCompilerOptions = {
  target: ScriptTarget.ES2022,
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  noLib: true,
  types: [],
  strict: true,
  strictPropertyInitialization: false,
  experimentalDecorators: true,
  noEmit: true,
  allowJs: true,
  jsx: JsxEmit.Preserve,
  skipLibCheck: false,
};
