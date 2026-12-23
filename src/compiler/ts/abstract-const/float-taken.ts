import type { Node } from 'typescript/ast';
import { isCallExpression, isNewExpression } from 'typescript/ast/is';
import { calleeOf } from '../lower/written-callee.js';
import { FLOAT_MISMATCH } from './edit-patterns.js';
import { writtenTypeText } from './written-syntax.js';

type FloatName = 'f32' | 'f64';

const ARGUMENT = /^Argument (\d+) of /;
const FLOAT_NAMES = /\bf(?:32|64)\b/g;

export const isFloatConversion = (operator: string): boolean =>
  operator === 'f32()' || operator === 'f64()';

const isFloatName = (text: string | undefined): text is FloatName =>
  text === 'f32' || text === 'f64';

function parameterType(at: Node, nth: number): string | undefined {
  if (!isCallExpression(at) && !isNewExpression(at)) return undefined;
  const parameter = calleeOf(at)?.parameters[nth - 1];
  return parameter && writtenTypeText(parameter, parameter.getSourceFile());
}

export function floatTaken(at: Node, message: string): FloatName | undefined {
  const mismatch = FLOAT_MISMATCH.exec(message)?.[0];
  if (mismatch === undefined) return undefined;
  const argument = ARGUMENT.exec(message);
  const written =
    argument === null
      ? mismatch.match(FLOAT_NAMES)?.at(-1)
      : (parameterType(at, Number(argument[1])) ?? 'f32');
  return isFloatName(written) ? written : undefined;
}
