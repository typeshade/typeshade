import { MATH_DECLARATION_NAMES } from './math-declarations.js';
import { MATH_ROW_NAMES } from './math-rows.js';
import { TEXTURE_DECLARATION_NAMES } from './texture-declarations.js';

export const PARAMETER_NAMES: Readonly<Record<string, readonly string[]>> = {
  ...MATH_ROW_NAMES,
  ...MATH_DECLARATION_NAMES,
  ...TEXTURE_DECLARATION_NAMES,
};

export function declarationForm(name: string, parameterTypes: readonly string[]): string {
  return `${name}(${parameterTypes.join(', ')})`;
}

export function parameterName(form: string, index: number): string {
  const names = PARAMETER_NAMES[form];
  if (names === undefined) throw new Error(`parameter-names: no entry for the form ${form}`);
  const name = names[index];
  if (name === undefined) {
    throw new Error(
      `parameter-names: the form ${form} names ${String(names.length)} parameters, not ${String(index + 1)}`,
    );
  }
  return name;
}

export function parameterList(name: string, parameterTypes: readonly string[]): string {
  const form = declarationForm(name, parameterTypes);
  return parameterTypes.map((type, i) => `${parameterName(form, i)}: ${type}`).join(', ');
}
