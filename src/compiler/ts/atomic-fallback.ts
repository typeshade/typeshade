import type ts from 'typescript';
import { makeDiagnostic, type TsCompilerDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';

export const atomicFallbackNotSupported = (sourceFile: ts.SourceFile): TsCompilerDiagnostic =>
  makeDiagnostic(
    sourceFile,
    undefined,
    'atomicFallback: the form of an atomic<vec2u> program for a device without the ' +
      '"atomic-vec2u-min-max" feature is not supported yet. Compile without the option for the ' +
      'native form, and run it on a device that has the feature.',
    TS_CODES.UNSUPPORTED,
  );
