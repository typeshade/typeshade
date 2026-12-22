import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { RawCompilerOptions } from 'typescript/sync';

export const LINK_COMPILER_OPTIONS: RawCompilerOptions = {
  noLib: true,
  noEmit: true,
  types: [],
  target: ScriptTarget.ES2022,
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  experimentalDecorators: true,
};
