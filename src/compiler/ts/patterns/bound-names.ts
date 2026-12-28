import type { BindingName } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';

export function boundNames(pattern: BindingName): string[] {
  if (isIdentifier(pattern)) return [pattern.text];
  return [...pattern.elements].flatMap((e) => (e.name === undefined ? [] : boundNames(e.name)));
}
