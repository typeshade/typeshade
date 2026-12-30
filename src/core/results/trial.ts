import type { CpuValue } from '../cpu-runtime.js';
import type { ShaderType } from '../ir/index.js';
import { typeKey } from '../ir/types.js';
import { setOwnField } from '../own-field.js';
import { hashOf, randomFrom, type Random } from './random.js';
import {
  NULL_ABSENCE,
  rankedMembers,
  rankedTags,
  UNDEFINED_ABSENCE,
  type Choice,
  type Shapes,
} from './shape.js';

export const RUNTIME_ARRAY_LENGTH = 64;

export interface Resource {
  readonly resource: true;
  readonly name: string;
  readonly type: ShaderType;
}

export const isResource = (value: unknown): value is Resource =>
  typeof value === 'object' && value !== null && (value as Resource).resource === true;

export interface TrialScope extends Shapes {
  readonly overrides: ReadonlyMap<string, number | boolean>;
}

const SPREADS = 6;
const EDGE = [0, 1, -1, 0.5];
const EDGE_INTEGER = [0, 1, 2, 3];

function spreadOf(run: number, random: Random): number {
  const spread = run % SPREADS;
  return spread === SPREADS - 1 ? Math.floor(random() * (SPREADS - 1)) : spread;
}

function float(random: Random, run: number): number {
  switch (spreadOf(run, random)) {
    case 0:
      return random();
    case 1:
      return random() * 2 - 1;
    case 2:
      return random() * 20 - 10;
    case 3:
      return random() * 2000 - 1000;
    default:
      return EDGE[Math.floor(random() * EDGE.length)]!;
  }
}

function unsigned(random: Random, run: number): number {
  switch (spreadOf(run, random)) {
    case 0:
      return Math.floor(random() * 4);
    case 1:
      return Math.floor(random() * 16);
    case 2:
      return Math.floor(random() * 256);
    case 3:
      return random() < 0.1 ? 0xffffffff : Math.floor(random() * 100000);
    default:
      return EDGE_INTEGER[Math.floor(random() * EDGE_INTEGER.length)]!;
  }
}

function signed(random: Random, run: number): number {
  const size = unsigned(random, run) | 0;
  return random() < 0.5 ? size : -size | 0;
}

export function trialValues(
  scope: TrialScope,
  run: number,
): (type: ShaderType, path: string) => CpuValue {
  const streams = new Map<string, Random>();
  const stream = (path: string, key: string): Random => {
    const name = `${path}|${key}`;
    let random = streams.get(name);
    if (random === undefined) {
      random = randomFrom(hashOf(`${String(run)}|${name}`));
      streams.set(name, random);
    }
    return random;
  };
  const scalar = (name: string, random: Random): number | boolean => {
    if (name === 'bool') return random() < 0.5;
    if (name === 'u32') return unsigned(random, run);
    if (name === 'i32') return signed(random, run);
    return Math.fround(float(random, run));
  };
  const value = (type: ShaderType, path: string, name: string): CpuValue => {
    const random = (): Random => stream(path, typeKey(type));
    switch (type.kind) {
      case 'scalar':
        return scalar(type.scalar, random());
      case 'atomic':
        return (
          type.elem === 'vec2u'
            ? [unsigned(random(), run), unsigned(random(), run)]
            : scalar(type.elem, random())
        ) as CpuValue;
      case 'f64': {
        const r = random();
        return float(r, run) * (1 + r() * 1e-9);
      }
      case 'vec': {
        const r = random();
        return Array.from({ length: type.n }, () => scalar(type.elem, r)) as CpuValue;
      }
      case 'vec64': {
        const r = random();
        return Array.from({ length: type.n }, () => float(r, run) * (1 + r() * 1e-9));
      }
      case 'mat': {
        const r = random();
        return Array.from({ length: type.cols * type.rows }, () =>
          type.elem === 'f64' ? float(r, run) * (1 + r() * 1e-9) : Math.fround(float(r, run)),
        );
      }
      case 'array': {
        const sized =
          type.sizeOverride === undefined ? undefined : scope.overrides.get(type.sizeOverride);
        const length = Number(sized ?? type.size ?? RUNTIME_ARRAY_LENGTH);
        return Array.from({ length }, () => value(type.elem, `${path}[]`, name)) as CpuValue;
      }
      case 'struct': {
        const choice = scope.choiceOf(type);
        if (choice !== undefined) return chosen(type.name, choice, path, name);
        return fieldsOf(type.name, path, name) as CpuValue;
      }
      case 'collection': {
        const r = random();
        const keys = Array.from({ length: 8 }, () => scalar(type.key, r) as number);
        const entry = type.value;
        return (entry === undefined
          ? new Set(keys)
          : new Map(
              keys.map((k, i) => [k, value(entry, `${path}{${String(i)}}`, name)]),
            )) as unknown as CpuValue;
      }
      default:
        return { resource: true, name, type } as unknown as CpuValue;
    }
  };
  const fieldsOf = (struct: string, path: string, name: string): Record<string, CpuValue> => {
    const out: Record<string, CpuValue> = {};
    for (const field of scope.structs.get(struct)?.fields ?? [])
      setOwnField(out, field.name, value(field.type, `${path}.${field.name}`, name));
    return out;
  };
  const chosen = (struct: string, choice: Choice, path: string, name: string): CpuValue => {
    const pick = (count: number): number => Math.floor(stream(path, 'choice')() * count);
    if (choice.kind === 'optional') {
      const out: Record<string, CpuValue> = {
        value: value(choice.inner, `${path}?`, name),
        present: pick(4) > 0,
      };
      if (choice.absence === (NULL_ABSENCE | UNDEFINED_ABSENCE)) out['isNull'] = pick(2) === 1;
      return out as CpuValue;
    }
    if (choice.kind === 'tagged') {
      const tags = rankedTags(choice, scope);
      const out = fieldsOf(struct, path, name);
      tags.forEach((tag, rank) => {
        for (const [written, held, type] of choice.forms.get(tag)?.fields ?? [])
          setOwnField(out, held, value(type, `${path}#${String(rank)}.${written}`, name));
      });
      out[choice.field] = (tags[pick(tags.length)] ?? 0) as CpuValue;
      return out as CpuValue;
    }
    const ranked = rankedMembers(choice.members, scope);
    const absent = [UNDEFINED_ABSENCE, NULL_ABSENCE].filter((bit) => (choice.absence & bit) !== 0);
    const at = pick(ranked.length + absent.length);
    const tag = ranked[at] ?? choice.members.length + at - ranked.length;
    const out: Record<string, CpuValue> = { tag: tag as CpuValue };
    ranked.forEach((member, rank) => {
      out[`m${String(member)}`] = value(choice.members[member]!, `${path}#${String(rank)}`, name);
    });
    return out as CpuValue;
  };
  return (type, path) => value(type, path, path.slice(path.indexOf(':') + 1));
}
