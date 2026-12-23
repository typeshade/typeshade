import type { EnumDeclaration, EnumMember, Identifier } from 'typescript/ast';
import { isEnumConstant } from './enum-constant.js';
import { evaluate } from './expressions.js';
import type { ExpressionContext } from './expressions.js';
import { isRefused, needsRun } from './values.js';
import type { Refused, Value } from './values.js';

const nameOf = (member: EnumMember): string | undefined =>
  (member.name as { readonly text?: string }).text;

const early = (key: string): Refused => needsRun(`it reads "${key}" before its declaration`);

function memberValue(name: string, value: Value): Value {
  return isRefused(value) || typeof value === 'number' || typeof value === 'string'
    ? value
    : needsRun(`"${name}" is not a number or a string`);
}

function after(member: string, value: Value, constant: boolean): Value {
  if (isRefused(value)) return value;
  if (typeof value !== 'number') return needsRun(`"${member}" is not a number`);
  return constant ? value + 1 : needsRun(`it has a member after the computed "${member}"`);
}

export function enumValue(
  name: string,
  declarations: readonly EnumDeclaration[],
  outer: ExpressionContext,
): Value {
  const fields = new Map<string, Value>();
  const members = new Set(declarations.flatMap((d) => d.members.map(nameOf)));
  const unfinished: Value = { of: 'object', fields, open: { name, missing: early } };
  const context: ExpressionContext = {
    sf: outer.sf,
    read(id: Identifier): Value {
      if (id.text === name) return unfinished;
      if (fields.has(id.text)) return fields.get(id.text);
      return members.has(id.text) ? early(id.text) : outer.read(id);
    },
  };
  let unknown: Refused | undefined;
  const constants = new Set<string>();
  for (const declaration of declarations) {
    let next: Value = 0;
    for (const member of declaration.members) {
      const key = nameOf(member);
      if (key === undefined) return needsRun(`"${name}" has a member with a computed name`);
      const written = member.initializer;
      const value = memberValue(
        `${name}.${key}`,
        written === undefined ? next : evaluate(written, context),
      );
      const constant = written === undefined || isEnumConstant(written, name, constants);
      if (constant) constants.add(key);
      if (isRefused(value)) unknown = value;
      fields.set(key, value);
      if (typeof value === 'number') fields.set(String(value), key);
      next = after(`${name}.${key}`, value, constant);
    }
  }
  const refusal = unknown;
  return refusal === undefined
    ? { of: 'object', fields, enumeration: true }
    : { of: 'object', fields, enumeration: true, open: { name, missing: () => refusal } };
}
