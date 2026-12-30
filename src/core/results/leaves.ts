import type { CpuValue } from '../cpu-runtime.js';
import type { ShaderType } from '../ir/index.js';
import {
  rankedMembers,
  NULL_ABSENCE,
  rankedTags,
  UNDEFINED_ABSENCE,
  type Choice,
  type Shapes,
} from './shape.js';

export type LeafValue = number | boolean | undefined;

export interface Leaf {
  readonly label: string;
  readonly value: LeafValue;
  readonly float: boolean;
  readonly group?: string;
}

const FLOAT_SCALAR = new Set(['f32']);

export function isFloatType(type: ShaderType): boolean {
  if (type.kind === 'f64' || type.kind === 'vec64' || type.kind === 'mat') return true;
  if (type.kind === 'vec') return FLOAT_SCALAR.has(type.elem);
  return type.kind === 'scalar' && FLOAT_SCALAR.has(type.scalar);
}

export function leavesOf(
  value: unknown,
  type: ShaderType,
  label: string,
  shapes: Shapes,
  out: Leaf[] = [],
): Leaf[] {
  switch (type.kind) {
    case 'struct': {
      const at = value as Record<string, CpuValue> | undefined;
      const choice = shapes.choiceOf(type);
      if (choice !== undefined && at !== undefined)
        return chosenLeaves(at, type, choice, label, shapes, out);
      for (const f of shapes.structs.get(type.name)?.fields ?? [])
        leavesOf(at?.[f.name], f.type, `${label}.${f.name}`, shapes, out);
      return out;
    }
    case 'array': {
      const at = (value ?? []) as readonly CpuValue[];
      for (let i = 0; i < at.length; i++)
        leavesOf(at[i], type.elem, `${label}[${String(i)}]`, shapes, out);
      return out;
    }
    case 'vec':
    case 'vec64':
    case 'mat': {
      const n = type.kind === 'mat' ? type.cols * type.rows : type.n;
      const at = value as readonly (number | boolean)[] | undefined;
      const float = isFloatType(type);
      for (let i = 0; i < n; i++)
        out.push({ label: `${label}[${String(i)}]`, value: at?.[i], float, group: label });
      return out;
    }
    case 'collection': {
      const entries = value instanceof Map ? [...value] : [...((value ?? []) as Set<number>)];
      entries.forEach((entry, i) => {
        const at = `${label}[${String(i)}]`;
        if (!(value instanceof Map)) {
          out.push({ label: at, value: entry as number, float: type.key === 'f32' });
          return;
        }
        const [key, item] = entry as [number, CpuValue];
        out.push({ label: `${at}.key`, value: key, float: type.key === 'f32' });
        leavesOf(item, type.value!, `${at}.value`, shapes, out);
      });
      return out;
    }
    case 'void':
      return out;
    case 'atomic':
      if (type.elem === 'vec2u') {
        const at = value as readonly number[] | undefined;
        for (let i = 0; i < 2; i++)
          out.push({ label: `${label}[${String(i)}]`, value: at?.[i], float: false });
        return out;
      }
      out.push({ label, value: value as LeafValue, float: false });
      return out;
    default:
      out.push({ label, value: value as LeafValue, float: isFloatType(type) });
      return out;
  }
}

export const MEMBER = '#member';
export const ABSENT = '#absent';

function chosenLeaves(
  value: Record<string, CpuValue>,
  type: ShaderType,
  choice: Choice,
  label: string,
  shapes: Shapes,
  out: Leaf[],
): Leaf[] {
  const note = (suffix: string, found: LeafValue): void => {
    out.push({ label: `${label}${suffix}`, value: found, float: false });
  };
  if (choice.kind === 'optional') {
    if (value['present'] === true)
      return leavesOf(value['value'], choice.inner, label, shapes, out);
    note(ABSENT, choice.absence === NULL_ABSENCE || value['isNull'] === true);
    return out;
  }
  if (choice.kind === 'union') {
    const tag = value['tag'] as unknown as number;
    const member = choice.members[tag];
    if (member === undefined) {
      const nullTag = choice.members.length + (choice.absence & UNDEFINED_ABSENCE);
      note(ABSENT, (choice.absence & NULL_ABSENCE) !== 0 && tag === nullTag);
      return out;
    }
    note(MEMBER, rankedMembers(choice.members, shapes).indexOf(tag));
    return leavesOf(value[`m${String(tag)}`], member, label, shapes, out);
  }
  const tag = value[choice.field] as unknown as number;
  const form = choice.forms.get(tag);
  if (form === undefined) {
    (shapes.structs.get((type as { name: string }).name)?.fields ?? []).forEach((f, i) =>
      leavesOf(value[f.name], f.type, `${label}.#${String(i)}`, shapes, out),
    );
    return out;
  }
  note(MEMBER, rankedTags(choice, shapes).indexOf(tag));
  for (const [written, held, part] of form.fields)
    leavesOf(value[held], part, `${label}.${written}`, shapes, out);
  return out;
}
