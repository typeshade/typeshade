import { objectListSentence, valueSentence } from './sentences.js';
import type { Read } from './sentences.js';
import { isCompound } from './values.js';
import type { Value } from './values.js';

export const numberText = (value: number, float: boolean): string => {
  if (Object.is(value, -0)) return float ? '-0.0' : '-0';
  if (Number.isInteger(value) && !float) return BigInt(value).toString();
  const text = String(value);
  return Number.isInteger(value) && !text.includes('e') ? `${text}.0` : text;
};

export function scalarText(value: number | boolean): string {
  return typeof value === 'boolean' ? String(value) : numberText(value, false);
}

const holdsFraction = (value: Value): boolean =>
  isCompound(value)
    ? value.of === 'array' && value.items.some(holdsFraction)
    : typeof value === 'number' && !Number.isInteger(value);

export type ListText = { readonly text: string } | { readonly refusal: string };

export function listText(read: Read, list: Value): ListText {
  const float = holdsFraction(list);
  let refusal: string | undefined;
  const text = (value: Value, shown: string): string => {
    if (isCompound(value) && value.of === 'array') {
      return `[${value.items.map((item, i) => text(item, `${shown}[${String(i)}]`)).join(', ')}]`;
    }
    const here = { shown, file: read.file };
    refusal ??=
      isCompound(value) && value.of === 'object'
        ? objectListSentence(read)
        : valueSentence(here, value);
    return typeof value === 'number' ? numberText(value, float) : String(value);
  };
  const written = text(list, read.shown);
  return refusal === undefined ? { text: written } : { refusal };
}
