import {
  fieldNameSentence,
  objectListSentence,
  valueSentence,
  wholeObjectSentence,
} from './sentences.js';
import type { Read } from './sentences.js';
import { isCompound } from './values.js';
import type { ObjectValue, Value } from './values.js';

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

export type ConstantText = { readonly text: string } | { readonly refusal: string };

export function listText(read: Read, list: Value): ConstantText {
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

const FIELD_NAME = /^[\p{ID_Start}_$][\p{ID_Continue}$\u200c\u200d]*$/u;

export const structLike = (value: Value): ObjectValue | undefined =>
  isCompound(value) &&
  value.of === 'object' &&
  value.open === undefined &&
  value.enumeration !== true
    ? value
    : undefined;

export function objectText(read: Read, object: ObjectValue): ConstantText {
  let refusal: string | undefined;
  const text = (value: Value, shown: string): string => {
    const here = { shown, file: read.file };
    const struct = structLike(value);
    if (struct !== undefined) {
      const fields = [...struct.fields].map(([key, field]) => {
        if (!FIELD_NAME.test(key) || key === '__proto__') refusal ??= fieldNameSentence(here, key);
        return `${key}: ${text(field, `${shown}.${key}`)}`;
      });
      return fields.length === 0 ? '{}' : `{ ${fields.join(', ')} }`;
    }
    if (isCompound(value) && value.of === 'array') {
      const list = listText(here, value);
      if ('text' in list) return list.text;
      refusal ??= list.refusal;
      return '';
    }
    refusal ??=
      isCompound(value) && (value.of === 'object' || value.of === 'namespace')
        ? wholeObjectSentence(here)
        : valueSentence(here, value);
    return typeof value === 'number' ? numberText(value, false) : String(value);
  };
  const written = text(object, read.shown);
  return refusal === undefined ? { text: written } : { refusal };
}
