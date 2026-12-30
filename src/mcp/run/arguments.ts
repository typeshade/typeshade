import type { CpuValue } from '../../core/cpu-runtime.js';
import type { FuncDecl, ShaderType, StructDecl } from '../../core/ir/index.js';
import { shownNameOf } from '../../core/ir/shown-name.js';
import { signatureOf, typeName } from './type-names.js';

export function checkArguments(
  decl: FuncDecl,
  given: readonly unknown[],
  structs: ReadonlyMap<string, StructDecl>,
  problems: string[],
): CpuValue[] {
  if (given.length !== decl.params.length) {
    problems.push(
      `${signatureOf(decl)} takes ${decl.params.length} argument` +
        `${decl.params.length === 1 ? '' : 's'}; ${given.length} given.`,
    );
    return [];
  }
  decl.params.forEach((p, i) => {
    const problem = shapeProblem(given[i], p.type, structs);
    if (problem !== undefined) problems.push(`argument ${shownNameOf(p)}: ${problem}`);
  });
  return given as CpuValue[];
}

function shapeProblem(
  value: unknown,
  type: ShaderType,
  structs: ReadonlyMap<string, StructDecl>,
): string | undefined {
  const want = typeName(type);
  const numbers = (n: number, element: 'number' | 'boolean'): string | undefined =>
    Array.isArray(value) && value.length === n && value.every((v) => typeof v === element)
      ? undefined
      : `expected ${want} as an array of ${n} ${element}s, got ${JSON.stringify(value)}`;
  switch (type.kind) {
    case 'scalar':
      if (type.scalar === 'bool') {
        return typeof value === 'boolean'
          ? undefined
          : `expected a boolean, got ${JSON.stringify(value)}`;
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return `expected ${want} as a number, got ${JSON.stringify(value)}`;
      }
      if (type.scalar !== 'f32' && !Number.isInteger(value)) return `expected an integer ${want}`;
      if (type.scalar === 'u32' && value < 0) return 'expected a u32, which is not negative';
      return undefined;
    case 'f64':
      return typeof value === 'number'
        ? undefined
        : `expected f64 as a number, got ${JSON.stringify(value)}`;
    case 'vec':
      return numbers(type.n, type.elem === 'bool' ? 'boolean' : 'number');
    case 'vec64':
      return numbers(type.n, 'number');
    case 'mat':
      return numbers(type.cols * type.rows, 'number');
    case 'array': {
      if (!Array.isArray(value))
        return `expected ${want} as an array, got ${JSON.stringify(value)}`;
      if (type.size !== undefined && value.length !== type.size) {
        return `expected ${type.size} elements, got ${value.length}`;
      }
      for (let i = 0; i < value.length; i++) {
        const inner = shapeProblem(value[i], type.elem, structs);
        if (inner !== undefined) return `element ${i}: ${inner}`;
      }
      return undefined;
    }
    case 'struct': {
      const decl = structs.get(type.name);
      if (
        decl === undefined ||
        typeof value !== 'object' ||
        value === null ||
        Array.isArray(value)
      ) {
        return `expected a ${type.name} as an object keyed by field name, got ${JSON.stringify(value)}`;
      }
      const record = value as Record<string, unknown>;
      const fields = new Set(decl.fields.map((f) => f.name));
      const unknown = Object.keys(record).filter((k) => !fields.has(k));
      if (unknown.length > 0) {
        return `${type.name} has no field ${unknown.join(', ')}; its fields are ${[...fields].join(', ')}`;
      }
      for (const field of decl.fields) {
        if (!Object.hasOwn(record, field.name)) return `${type.name}.${field.name} is missing`;
        const inner = shapeProblem(record[field.name], field.type, structs);
        if (inner !== undefined) return `${type.name}.${field.name}: ${inner}`;
      }
      return undefined;
    }
    default:
      return `a ${want} cannot be passed to a CPU run`;
  }
}
