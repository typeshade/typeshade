import type { SourceFile } from 'typescript/ast';
import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { runtimeBuildRefusal } from './reached.js';

export const runtimeBuildDiagnostic = (
  sourceFile: SourceFile,
  m: ModuleDecl,
  names: readonly string[],
): TsCompilerDiagnostic =>
  makeDiagnostic(sourceFile, undefined, runtimeBuildRefusal(m, names), TS_CODES.UNSUPPORTED);
