// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expression } from 'typescript/ast';
import { isWrapper } from '../../syntax/wrapper.js';

export function unwrapped(x: Expression): Expression {
  return isWrapper(x) ? unwrapped(x.expression) : x;
}
