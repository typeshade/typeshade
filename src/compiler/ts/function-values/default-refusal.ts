// Implements: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isFunctionValue } from './registry.js';
import { wantedFunctionType } from './wanted.js';

const cannotMake = (d: TsCompilerDiagnostic): boolean =>
  d.code === TS_CODES.UNSUPPORTED &&
  (d.message.startsWith('Unsupported expression') || d.message.includes('is a function, and'));

export function madeFunctionDefault(
  param: string,
  want: ShaderType,
  said: readonly TsCompilerDiagnostic[],
): string | undefined {
  if (!isFunctionValue(wantedFunctionType(want)) || !said.some(cannotMake)) return undefined;
  return (
    `The default for "${param}" is a function written there, or a generic one, which is not ` +
    `supported yet: name a function of the file that is not generic, or apply the value in the ` +
    `body with "??".`
  );
}
