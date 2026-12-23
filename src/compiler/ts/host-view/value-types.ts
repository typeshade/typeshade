import type { HostType } from '../../../core/host-values.js';
import { commentLines, type DocBlock } from '../host-docs.js';
import { hoverReason } from './hover-reason.js';
import { propName } from '../host-face-shared.js';
import { matName, vecName } from './spellings.js';

export function argType(t: HostType, named: ReadonlyMap<string, string>): string {
  switch (t.k) {
    case 'num':
      return t.t;
    case 'bool':
      return 'bool';
    case 'key':
      return t.s;
    case 'void':
      return 'void';
    case 'vec':
      return vecName(t.n, t.e);
    case 'mat':
      return matName(t.c, t.r, t.e);
    case 'arr':
      return `array<${argType(t.e, named)}, ${t.n}>`;
    case 'rec':
      return `{ ${t.m.map((m) => `readonly ${JSON.stringify(m)}: ${argType(t.e, named)}`).join('; ')} }`;
    case 'struct':
      return (
        named.get(t.s) ??
        `{ ${t.f.map(([n, ft]) => `readonly ${propName(n)}: ${argType(ft, named)}`).join('; ')} }`
      );
  }
}

export function resultType(t: HostType, named: ReadonlyMap<string, string>): string {
  switch (t.k) {
    case 'num':
    case 'bool':
    case 'key':
    case 'void':
    case 'vec':
    case 'mat':
      return argType(t, named);
    case 'arr':
      return `array<${resultType(t.e, named)}, ${t.n}>`;
    case 'rec':
      return `{ ${t.m.map((m) => `${JSON.stringify(m)}: ${resultType(t.e, named)}`).join('; ')} }`;
    case 'struct':
      return named.get(t.s) ?? structBody(t, named);
  }
}

export function fieldsBody(
  fields: readonly (readonly [string, string])[],
  fieldDocs?: ReadonlyMap<string, readonly DocBlock[]>,
): string {
  if (fieldDocs === undefined || !fields.some(([n]) => fieldDocs.has(n)))
    return `{ ${fields.map(([n, t]) => `${propName(n)}: ${t}`).join('; ')} }`;
  const lines = fields.flatMap(([n, t]) => [
    ...commentLines(fieldDocs.get(n) ?? [], undefined, '  '),
    `  ${propName(n)}: ${t};`,
  ]);
  return `{\n${lines.join('\n')}\n}`;
}

export function structBody(
  t: HostType & { k: 'struct' },
  named: ReadonlyMap<string, string>,
  fieldDocs?: ReadonlyMap<string, readonly DocBlock[]>,
): string {
  return fieldsBody(
    t.f.map(([n, ft]) => [n, resultType(ft, named)] as const),
    fieldDocs,
  );
}

export function enumBody(
  members: readonly (readonly [string, number])[],
  memberDocs?: ReadonlyMap<string, readonly DocBlock[]>,
): string {
  if (memberDocs === undefined || !members.some(([n]) => memberDocs.has(n)))
    return `{ ${members.map(([n, v]) => `readonly ${n}: ${v}`).join('; ')}; readonly [value: number]: string }`;
  const lines = members.flatMap(([n, v]) => [
    ...commentLines(memberDocs.get(n) ?? [], undefined, '  '),
    `  readonly ${n}: ${v};`,
  ]);
  return `{\n${lines.join('\n')}\n  readonly [value: number]: string;\n}`;
}

export const notCallable = (reason: string): string =>
  `Not callable from host code: ${hoverReason(reason)}.`;
