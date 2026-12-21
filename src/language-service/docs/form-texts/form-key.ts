import { declarationForm } from '../parameter-names/index.js';

const collapsed = (type: string): string => type.replace(/\s+/g, ' ').replace(/^\|\s*/, '');

export function formKeyOf(
  name: string,
  parameterTypes: readonly string[],
  row?: { readonly signature: string },
): string {
  return row === undefined ? declarationForm(name, parameterTypes.map(collapsed)) : row.signature;
}
