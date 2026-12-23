import type { FallbackTexts } from '../../form-types/index.js';
import { oneOf } from './lists.js';

export const FALLBACK_TEXTS: FallbackTexts = {
  typeParameter(parameter, admitted, initial) {
    const subject = parameter === undefined ? 'A type' : `The type of \`${parameter}\``;
    const list = admitted === undefined ? '' : `: ${oneOf(admitted)}`;
    const defaulted = initial === undefined ? '' : ` Defaults to \`${initial}\`.`;
    return `${subject}${list}.${defaulted}`;
  },
  argument: (name) => `The \`${name}\` argument.`,
  result: (type) => (type === undefined ? 'The result.' : `The result, of type \`${type}\`.`),
};

export const specificationName = (text: string, name: string): string =>
  `${text} WGSL names it \`${name}\`.`;
