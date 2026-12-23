import type { Value } from './values.js';
import { isCompound } from './values.js';

const HOST_FILE = 'a plain TypeScript file. A shader module imports only constants from one.';

export interface Read {
  readonly shown: string;
  readonly file: string;
}

const named = ({ shown, file }: Read): string => `"${shown}" of "${file}"`;

export function typeSentence(read: Read): string {
  return `"${read.shown}" is a type of "${read.file}", ${HOST_FILE}`;
}

export function notATypeSentence(read: Read): string {
  return `${named(read)} gives a value and is not a type.`;
}

export function reExportSentence(read: Read): string {
  return (
    `Re-exporting ${named(read)}, a plain TypeScript file, from a shader module is not ` +
    `supported yet. Import it, and export a constant of it: export const value = ${read.shown};`
  );
}

export function writeSentence(read: Read): string {
  return `${named(read)} is a constant of a plain TypeScript file, and a shader cannot write it.`;
}

export function writtenAfterNamingSentence(name: string, read: Read): string {
  return (
    `"${name}" may name the object of ${named(read)}, a constant of a plain TypeScript file, ` +
    `and the function writes an object after that. A shader cannot write that constant, and one ` +
    `object under two names is not supported yet (change 0142, stage 2).`
  );
}

export function computedKeySentence(read: Read): string {
  return (
    `Reading a field of ${named(read)} by a computed key is not supported yet. ` +
    `Write the field's name.`
  );
}

export function wholeObjectSentence(read: Read): string {
  return `${named(read)} is an object, and reading it as a whole is not supported yet. Read one field of it.`;
}

export function fieldNameSentence(read: Read, key: string): string {
  return `${named(read)} has a field "${key}", and a field of that name is not supported yet.`;
}

export function noStructSentence(read: Read): string {
  return (
    `${named(read)} is an object, and the compiler finds no one struct of the program for its ` +
    `fields. Reading it as a whole here is not supported yet.`
  );
}

export function misfitSentence(read: Read, value: string, type: string): string {
  return `${named(read)} is ${value}, which a field of type ${type} cannot hold.`;
}

export function nestedListSentence(read: Read): string {
  return `${named(read)} is a list of lists, which is not supported yet.`;
}

export function objectListSentence(read: Read): string {
  return `${named(read)} is a list that holds objects, which is not supported yet.`;
}

export function valueSentence(read: Read, value: Value): string | undefined {
  if (typeof value === 'boolean') return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value)
      ? undefined
      : `${named(read)} is ${String(value)}, which is not a constant a shader can hold.`;
  }
  if (!isCompound(value)) {
    const what = value === undefined || value === null ? String(value) : `a ${typeof value}`;
    return `${named(read)} is ${what}, which a shader has no value for.`;
  }
  switch (value.of) {
    case 'refused':
      if (value.kind === 'variable') {
        return (
          `"${read.shown}" is a variable of "${read.file}", and host code can change it. ` +
          `Declare it with const, or pass it as a uniform.`
        );
      }
      if (value.kind === 'type') return typeSentence(read);
      if (value.kind === 'written') return `${named(read)} is not constant: ${value.detail}.`;
      return `${named(read)} has no value at compile time: ${value.detail}.`;
    case 'function':
    case 'class':
      return read.shown.includes('.') || read.shown.includes('[')
        ? `${named(read)} is a ${value.of}, which a shader has no value for.`
        : `"${read.shown}" is a ${value.of} of "${read.file}", ${HOST_FILE}`;
    default:
      return undefined;
  }
}
