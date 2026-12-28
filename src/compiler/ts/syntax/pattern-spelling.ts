import type { BindingName, Node } from 'typescript/ast';
import { isIdentifier, isObjectBindingPattern } from 'typescript/ast/is';

export function patternSpelling(name: BindingName, text: (node: Node) => string): string {
  if (isIdentifier(name)) return name.text;
  const object = isObjectBindingPattern(name);
  const elements = [...name.elements].map((e) => {
    const held = e as Partial<typeof e> & Node;
    if (held.name === undefined) return '';
    const rest = held.dotDotDotToken === undefined ? '' : '...';
    const key = held.propertyName === undefined ? '' : `${text(held.propertyName)}: `;
    const value = held.initializer === undefined ? '' : ` = ${text(held.initializer)}`;
    return `${rest}${key}${patternSpelling(held.name, text)}${value}`;
  });
  const inside = elements.join(', ');
  if (!object) return `[${inside}]`;
  return inside === '' ? '{}' : `{ ${inside} }`;
}
