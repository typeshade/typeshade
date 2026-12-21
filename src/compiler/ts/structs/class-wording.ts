import { ts } from '../api/index.js';
import { mixinShown } from '../mixins.js';

export const a = (kind: string): string => (/^[aeiou]/.test(kind) ? `an ${kind}` : `a ${kind}`);

export function writtenOwner(cls: ts.ClassLikeDeclaration): string {
  return ts.isClassExpression(cls) ? mixinShown(cls) : (cls.name?.text ?? '');
}

export const twoBodies = (owner: string, name: string): string =>
  `"${owner}.${name}" has two bodies; a method has one body, with overload signatures above it ` +
  `for each shape it takes.`;

export const twoHalves = (owner: string, name: string, half: 'get' | 'set'): string =>
  `"${owner}.${name}" has two ${half}ters; an accessor has one body.`;
