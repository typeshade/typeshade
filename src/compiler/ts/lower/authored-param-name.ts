import { shownNameOf } from '../../../core/ir/shown-name.js';

export const authoredParamName = shownNameOf;

export function renameParam(param: { readonly name: string }, name: string): void {
  Object.assign(param, { shownName: shownNameOf(param), name });
}
