import { resolvePath } from './paths.js';
import type { CliHost } from './run.js';

export type Is = (value: unknown) => boolean;

export const text: Is = (v) => typeof v === 'string';
export const number: Is = (v) => typeof v === 'number';
export const orNull =
  (is: Is): Is =>
  (v) =>
    v === null || is(v);
export const list =
  (is: Is): Is =>
  (v) =>
    Array.isArray(v) && v.every(is);
export const record =
  (fields: Readonly<Record<string, Is>>): Is =>
  (v) =>
    typeof v === 'object' &&
    v !== null &&
    Object.entries(fields).every(([name, is]) => is((v as Record<string, unknown>)[name]));
export const recordOf =
  (is: Is): Is =>
  (v) =>
    typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every(is);

const BYTE_ORDER_MARK = 0xfeff;

export interface SavedJson {
  readonly value: unknown;
}

export function readSavedJson(host: CliHost, name: string, what: string): SavedJson | string {
  const json = host.readFile(resolvePath(host.cwd, name));
  if (json === undefined) return `cannot read ${name}.`;
  if (json.includes('\0'))
    return `${name} is not UTF-8. The ">" of Windows PowerShell 5.1 writes UTF-16: write the ${what} in cmd or PowerShell 7, or with | Out-File -Encoding utf8 ${name}.`;
  try {
    return { value: JSON.parse(json.charCodeAt(0) === BYTE_ORDER_MARK ? json.slice(1) : json) };
  } catch {
    return { value: undefined };
  }
}
