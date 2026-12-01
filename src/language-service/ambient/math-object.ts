import {
  MATH_FN_ALIAS,
  MATH_FN_ARITY,
  MATH_EXPAND_ALIAS,
  MATH_CONST_ALIAS,
} from '../../compiler/ts/math-alias.js';
import { EXPAND_ARITY } from '../../compiler/ts/math-expand.js';
import { MATH_MEMBER_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

const MATH_PARAMETER_NAMES: Readonly<Record<string, readonly string[]>> = {
  atan2: ['y', 'x'],
  pow: ['base', 'exponent'],
};

const MATH_ALSO_TAKES: Readonly<Record<string, string>> = { atan: 'atan2' };

function mathParameters(form: string, fewest: number, most: number): string {
  const names =
    MATH_PARAMETER_NAMES[form] ?? (most === 1 ? ['x'] : ['a', 'b', 'c', 'd'].slice(0, most));
  return names.map((n, i) => `${n}${i < fewest ? '' : '?'}: number`).join(', ');
}

function mathMethod(name: string, form: string, parameters: string): string {
  const line = `  ${name}(${parameters}): number`;
  const doc = MATH_MEMBER_DOCS[form];
  if (!doc) return line;
  return `  ${renderJSDoc(doc).split('\n').join('\n  ')}\n${line}`;
}

const mathMethods = [
  ...Object.keys(MATH_FN_ALIAS).flatMap((name) =>
    [name, MATH_ALSO_TAKES[name]].flatMap((form) => {
      if (form === undefined) return [];
      const arity = MATH_FN_ARITY[MATH_FN_ALIAS[form]!]!;
      return [mathMethod(name, form, mathParameters(form, arity, arity))];
    }),
  ),
  ...Object.keys(MATH_EXPAND_ALIAS).map((name) => {
    const [fewest, most] = EXPAND_ARITY[MATH_EXPAND_ALIAS[name]!];
    return mathMethod(name, name, mathParameters(name, fewest, most));
  }),
  mathMethod('random', 'random', ''),
].join('\n');

const mathConstants = Object.keys(MATH_CONST_ALIAS)
  .map((name) => {
    const line = `  readonly ${name}: f32`;
    const doc = MATH_MEMBER_DOCS[name];
    if (!doc) return line;
    return `  ${renderJSDoc(doc).split('\n').join('\n  ')}\n${line}`;
  })
  .join('\n');

export const MATH_OBJECT_DTS = `interface MathObject {
${mathMethods}
${mathConstants}
}
declare const Math: MathObject

`;
