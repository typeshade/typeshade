import type { AuthorInputs } from '../../compiler/results/record.js';
import type { CliHost } from '../run.js';
import { readSavedJson } from '../saved-file.js';

const KEYS = ['bindings', 'invocations', 'args'];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function readInputsFile(host: CliHost, name: string): AuthorInputs | string {
  const read = readSavedJson(host, name, 'file');
  if (typeof read === 'string') return read;
  return inputsProblem(read.value, name) ?? (read.value as AuthorInputs);
}

export function inputsProblem(value: unknown, name: string): string | undefined {
  if (!isObject(value)) return `${name} is no JSON object of inputs.`;
  const unknown = Object.keys(value).find((k) => !KEYS.includes(k));
  if (unknown !== undefined)
    return `${name} has the key "${unknown}"; it takes ${KEYS.join(', ')}.`;
  const wrong = KEYS.find((k) => value[k] !== undefined && !isObject(value[k]));
  if (wrong !== undefined) return `${name}: "${wrong}" takes an object keyed by name.`;
  return undefined;
}
