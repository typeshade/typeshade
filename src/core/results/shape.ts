import type { ShaderType, StructDecl } from '../ir/index.js';
import { typeName } from '../debug/type-names.js';
import { typeKey } from '../ir/types.js';

export interface Form {
  readonly name: string;
  readonly fields: readonly (readonly [written: string, held: string, type: ShaderType])[];
}

export type Choice =
  | { readonly kind: 'union'; readonly members: readonly ShaderType[]; readonly absence: number }
  | { readonly kind: 'optional'; readonly inner: ShaderType; readonly absence: number }
  | {
      readonly kind: 'tagged';
      readonly field: string;
      readonly tags: readonly number[];
      readonly forms: ReadonlyMap<number, Form>;
    };

export interface Shapes {
  readonly structs: ReadonlyMap<string, StructDecl>;
  readonly choiceOf: (type: ShaderType) => Choice | undefined;
}

export const UNDEFINED_ABSENCE = 1;
export const NULL_ABSENCE = 2;

const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const record = (fields: readonly (readonly [string, ShaderType])[], shapes: Shapes): string =>
  `{${fields
    .map(([name, type]) => `${name}:${shapeOf(type, shapes)}`)
    .sort(order)
    .join(',')}}`;

export const formShape = (form: Form, shapes: Shapes): string =>
  record(
    form.fields.map(([written, , type]) => [written, type]),
    shapes,
  );

export function shapeOf(type: ShaderType, shapes: Shapes): string {
  if (type.kind === 'array')
    return `array<${shapeOf(type.elem, shapes)},${String(type.sizeOverride ?? type.size ?? '')}>`;
  if (type.kind === 'collection')
    return `collection<${type.key}${type.value === undefined ? '' : `,${shapeOf(type.value, shapes)}`}>`;
  if (type.kind !== 'struct') return typeName(type);
  const choice = shapes.choiceOf(type);
  if (choice?.kind === 'optional') return `${shapeOf(choice.inner, shapes)}?${choice.absence}`;
  if (choice?.kind === 'union')
    return `(${choice.members
      .map((m) => shapeOf(m, shapes))
      .sort(order)
      .join('|')})${choice.absence}`;
  const fields = shapes.structs.get(type.name)?.fields ?? [];
  if (choice === undefined)
    return record(
      fields.map((f) => [f.name, f.type]),
      shapes,
    );
  const forms = [...choice.forms.values()].map((f) => formShape(f, shapes)).sort(order);
  return `tagged(${forms.join('|')};${fields.map((f) => typeKey(f.type)).join(',')})`;
}

export function rankedMembers(members: readonly ShaderType[], shapes: Shapes): readonly number[] {
  const keyed = members.map((m, i) => [shapeOf(m, shapes), typeName(m), i] as const);
  return keyed
    .sort(([a, m, i], [b, n, j]) => order(a, b) || order(m, n) || i - j)
    .map(([, , i]) => i);
}

export function rankedTags(
  choice: Extract<Choice, { kind: 'tagged' }>,
  shapes: Shapes,
): readonly number[] {
  const key = (tag: number): string => {
    const form = choice.forms.get(tag);
    return form === undefined ? '' : formShape(form, shapes);
  };
  return [...choice.tags].sort((a, b) => order(key(a), key(b)) || a - b);
}
