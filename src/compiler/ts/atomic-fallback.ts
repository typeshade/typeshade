import type { ts } from './api/index.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';

export const atomicFallbackNotSupported = (
  sourceFile: ts.SourceFile,
  why: string,
): TsCompilerDiagnostic =>
  makeDiagnostic(sourceFile, undefined, `atomicFallback: ${why}`, TS_CODES.UNSUPPORTED);
