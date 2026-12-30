import { shapeProblem } from '../../core/debug/arguments.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import type { ShaderType } from '../../core/ir/index.js';
import { setOwnField } from '../../core/own-field.js';
import { NULL_ABSENCE, type Choice, type Shapes } from '../../core/results/shape.js';
import { showType } from './show-type.js';

export interface Report {
  readonly problems: string[];
  readonly removed: string[];
}

const RANGES = {
  i32: [-(2 ** 31), 2 ** 31 - 1],
  u32: [0, 2 ** 32 - 1],
} as const;

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function integerProblem(value: unknown, kind: string): string | undefined {
  if (kind !== 'i32' && kind !== 'u32') return undefined;
  const [low, high] = RANGES[kind];
  const n = value as number;
  if (!Number.isInteger(n)) return `expected an integer ${kind}, got ${JSON.stringify(value)}`;
  return n < low || n > high ? `${String(n)} is outside the range of ${kind}` : undefined;
}

function leafProblem(given: unknown, type: ShaderType, shapes: Shapes): string | undefined {
  if (type.kind === 'atomic') {
    const element = {
      kind: 'scalar',
      scalar: type.elem === 'vec2u' ? 'u32' : type.elem,
    } as const;
    if (type.elem !== 'vec2u') return leafProblem(given, element as ShaderType, shapes);
    if (!Array.isArray(given) || given.length !== 2) return 'expected a vec2u as an array of 2';
    return given.map((v) => leafProblem(v, element as ShaderType, shapes)).find((p) => p);
  }
  const problem = shapeProblem(given, type, shapes.structs);
  if (problem !== undefined) return problem;
  if (type.kind === 'scalar') return integerProblem(given, type.scalar);
  if (type.kind === 'vec')
    return (given as unknown[]).map((v) => integerProblem(v, type.elem)).find((p) => p);
  return undefined;
}

function rounded(given: unknown, type: ShaderType): CpuValue {
  if (type.kind === 'scalar' && type.scalar === 'f32') return Math.fround(given as number);
  const floats =
    (type.kind === 'vec' && type.elem === 'f32') || (type.kind === 'mat' && type.elem === 'f32');
  return (floats ? (given as number[]).map(Math.fround) : given) as CpuValue;
}

export function overlay(
  trial: unknown,
  given: unknown,
  type: ShaderType,
  shapes: Shapes,
  path: string,
  report: Report,
): CpuValue {
  const refuse = (problem: string): CpuValue => {
    report.problems.push(`${path}: ${problem}`);
    return trial as CpuValue;
  };
  if (type.kind === 'struct') {
    const choice = shapes.choiceOf(type);
    if (choice !== undefined && choice.kind !== 'tagged')
      return chosen(trial, given, type, choice, shapes, path, report);
    const decl = shapes.structs.get(type.name);
    if (!isObject(given) || decl === undefined)
      return refuse(`expected a ${type.name} as an object keyed by field name`);
    const out: Record<string, CpuValue> = {
      ...(trial as Record<string, CpuValue>),
    };
    for (const [name, value] of Object.entries(given)) {
      const field = decl.fields.find((f) => f.name === name);
      if (field === undefined) report.removed.push(`${path}: ${type.name} has no field "${name}"`);
      else
        setOwnField(
          out,
          name,
          overlay(out[name], value, field.type, shapes, `${path}.${name}`, report),
        );
    }
    return out as CpuValue;
  }
  if (type.kind === 'array') {
    if (!Array.isArray(given) || (type.size !== undefined && given.length !== type.size)) {
      const size = type.size === undefined ? '' : ` of ${String(type.size)} elements`;
      return refuse(`expected an array${size}`);
    }
    const base = (trial ?? []) as readonly CpuValue[];
    return given.map((g, i) =>
      overlay(base[i % base.length], g, type.elem, shapes, `${path}[${String(i)}]`, report),
    ) as CpuValue;
  }
  if (type.kind === 'collection') {
    const what = type.value === undefined ? 'keys' : 'pairs';
    if (!Array.isArray(given)) return refuse(`expected an array of ${what}`);
    const keys = type.value === undefined ? given : given.map((pair) => (pair as unknown[])?.[0]);
    const key = { kind: 'scalar', scalar: type.key } as ShaderType;
    const bad = keys.map((k) => leafProblem(k, key, shapes)).find((p) => p);
    if (bad !== undefined) return refuse(bad);
    return (type.value === undefined
      ? new Set(given)
      : new Map(given as [unknown, unknown][])) as unknown as CpuValue;
  }
  const problem = leafProblem(given, type, shapes);
  return problem === undefined ? rounded(given, type) : refuse(problem);
}

function chosen(
  trial: unknown,
  given: unknown,
  type: ShaderType,
  choice: Exclude<Choice, { kind: 'tagged' }>,
  shapes: Shapes,
  path: string,
  report: Report,
): CpuValue {
  const base = (trial ?? {}) as Record<string, CpuValue>;
  const nullable = (choice.absence & NULL_ABSENCE) !== 0;
  const expected = `${path}: expected ${showType(type, shapes)}`;
  if (choice.kind === 'optional') {
    if (given === null && nullable)
      return { ...base, present: false, isNull: true } as unknown as CpuValue;
    const value = overlay(base['value'], given, choice.inner, shapes, path, report);
    return { ...base, value, present: true } as unknown as CpuValue;
  }
  const members = choice.members.length;
  if (given === null && nullable)
    return {
      ...base,
      tag: members + (choice.absence & 1),
    } as unknown as CpuValue;
  const fits = choice.members.flatMap((member, i) => {
    const found: Report = { problems: [], removed: [] };
    const value = overlay(base[`m${String(i)}`], given, member, shapes, path, found);
    return found.problems.length + found.removed.length === 0 ? [{ i, value }] : [];
  });
  if (fits.length !== 1) {
    report.problems.push(expected);
    return trial as CpuValue;
  }
  const [{ i, value }] = fits as [{ i: number; value: CpuValue }];
  return { ...base, tag: i, [`m${String(i)}`]: value } as unknown as CpuValue;
}
