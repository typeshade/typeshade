import type { BindingPattern, Expression, VariableDeclaration } from 'typescript/ast';
import {
  isArrayBindingPattern,
  isIdentifier,
  isObjectBindingPattern,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { unknownNameSentence } from '../unknown-names.js';
import { readEarlySentence } from '../unknown-sentences.js';
import { earlyRead } from './early-reads.js';
import {
  annotationRefusal,
  elementRefusal,
  positionsRefusal,
  type PatternRefusal,
} from './element-refusal.js';
import { partsOf, writtenSource, takersOf, type WrittenPart } from './written-parts.js';

export function shapeRefusal(pattern: BindingPattern): PatternRefusal | undefined {
  const inArray = isArrayBindingPattern(pattern);
  for (const element of pattern.elements) {
    const refusal = elementRefusal(element, inArray);
    if (refusal !== undefined) return refusal;
    if (element.name === undefined || isIdentifier(element.name)) continue;
    const inner = shapeRefusal(element.name);
    if (inner !== undefined) return inner;
  }
  return undefined;
}

export function literalRefusal(
  pattern: BindingPattern,
  value: Expression,
): PatternRefusal | undefined {
  const source = writtenSource(value);
  const parts = partsOf([pattern], source);
  if (parts === undefined) return undefined;
  if (isArrayBindingPattern(pattern) && pattern.elements.length > parts.length)
    return positionsRefusal(pattern, pattern.elements.length, parts.length);
  for (const [index, element] of pattern.elements.entries()) {
    if (element.name === undefined) continue;
    const key = element.propertyName ?? element.name;
    const name = isObjectBindingPattern(pattern) && isIdentifier(key) ? key.text : String(index);
    const part = parts.find((p) => p.key === name);
    if (part === undefined) {
      const mistake = `"${source.getText().replace(/\s+/g, ' ')}" has no field "${name}".`;
      const message = unknownNameSentence(mistake, name, [parts.map((p) => p.key)]);
      return { at: element, message, code: TS_CODES.UNKNOWN_NAME };
    }
    if (isIdentifier(element.name)) continue;
    const inner = literalRefusal(element.name, part.value);
    if (inner !== undefined) return inner;
  }
  return unreadRefusal(pattern, parts);
}

const isWholeAndEmpty = (pattern: BindingPattern): boolean =>
  pattern.elements.length === 0 && isVariableDeclaration(pattern.parent);

function unreadRefusal(
  pattern: BindingPattern,
  parts: readonly WrittenPart[],
): PatternRefusal | undefined {
  if (!isObjectBindingPattern(pattern) || isWholeAndEmpty(pattern)) return undefined;
  const taken = new Set(takersOf(pattern).map((t) => t.key));
  const unread = parts.find((p) => !taken.has(p.key));
  return (
    unread && {
      at: unread.value.parent,
      message:
        `The pattern does not take the field "${unread.key}" of this object, and TypeScript ` +
        `refuses a field that nothing can read. Take it, or remove it from the object.`,
      code: TS_CODES.UNKNOWN_NAME,
    }
  );
}

function earlyRefusal(decl: VariableDeclaration): PatternRefusal | undefined {
  const at = earlyRead(decl);
  return at && { at, message: readEarlySentence(at.text), code: TS_CODES.UNKNOWN_NAME };
}

export function patternRefusal(decl: VariableDeclaration): PatternRefusal | undefined {
  if (isIdentifier(decl.name)) return undefined;
  if (decl.type !== undefined && isObjectBindingPattern(decl.name))
    return annotationRefusal(decl.type);
  if (decl.initializer === undefined) return shapeRefusal(decl.name);
  return (
    shapeRefusal(decl.name) ?? literalRefusal(decl.name, decl.initializer) ?? earlyRefusal(decl)
  );
}
