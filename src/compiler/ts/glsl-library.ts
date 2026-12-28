import type { ModuleDecl } from '../../core/ir/nodes.js';
import { emitGlslFragment } from '../../core/backends/glsl.js';
import { CHECK_FN } from '../../core/check-message.js';
import { EmitChoiceError } from '../../core/emit-choice-error.js';
import type { SourceFile } from 'typescript/ast';
import { backendDiagnostic, type TsCompilerDiagnostic } from './diagnostic.js';

export type GlslLibrary =
  { readonly library: string } | { readonly refusal: string; readonly fragmentHasIt?: true };

const isHostSymbol = (name: string): boolean => name !== CHECK_FN && !name.startsWith('console.');

const HEADER_PRECISION = /^precision \w+ (float|int);$/;

export function glslLibrary(m: ModuleDecl): GlslLibrary {
  const fragment = emitGlslFragment(m);
  if (fragment.preamble.some((line) => line.startsWith('#extension')))
    return {
      refusal:
        'the module needs an #extension directive, which must come before every other token of the ' +
        'host shader, so glsl.library is not given; paste the result of emitGlslFragment instead',
      fragmentHasIt: true,
    };
  if (fragment.requires.includes(CHECK_FN))
    return {
      refusal:
        'the module has a checked cast or a recursive call, whose check is written only into a stage entry, ' +
        'so glsl.library is not given; add an entry or read requires of emitGlslFragment instead',
    };
  const hostSymbols = fragment.requires.filter(isHostSymbol);
  if (hostSymbols.length > 0)
    return {
      refusal:
        `the module needs host symbols (${hostSymbols.join(', ')}) that glsl.library does not ` +
        'list, so it is not given; read requires of emitGlslFragment instead',
      fragmentHasIt: true,
    };
  const samplerLines = fragment.preamble.filter(
    (line) => line.startsWith('precision ') && !HEADER_PRECISION.test(line),
  );
  const text = samplerLines.map((line) => `${line}\n`).join('') + fragment.source;
  return { library: text.trim() === '' ? '' : text };
}

export function noLibraryDiagnostic(
  sourceFile: SourceFile,
  lib: Extract<GlslLibrary, { readonly refusal: string }>,
): TsCompilerDiagnostic {
  const why = lib.fragmentHasIt ? new EmitChoiceError(lib.refusal) : new Error(lib.refusal);
  return backendDiagnostic(sourceFile, why, 'warning');
}
