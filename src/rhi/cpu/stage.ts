import { specializedWorkgroupShape } from '../../core/overrides.js';
import { setOwnField } from '../../core/own-field.js';
import {
  checkWorkgroupMemory,
  cpuOverrideValues,
  resizesWorkgroupMemory,
  specializedZeros,
  type SpecializedEntry,
} from '../../core/workgroup-memory.js';
import type { CpuCode, CpuEntry, CpuIo, CpuIoField, CpuProgram } from '../cpu-program.js';
import type { RhiShaderModule } from '../rhi.js';
import type { CpuModule } from './handles.js';

export interface Stage {
  readonly program: CpuProgram;
  readonly code: CpuCode;
  readonly entry: CpuEntry;
  readonly name: string;
  readonly workgroupZero: CpuProgram['workgroupZero'];
}

export function argOf(io: CpuIo, value: (f: CpuIoField) => unknown): unknown {
  if (io.kind === 'field') return value(io.field);
  const out: Record<string, unknown> = {};
  for (const f of io.fields) setOwnField(out, f.name, value(f));
  return out;
}

export function fieldsOf(io: CpuIo, result: unknown): [CpuIoField, unknown][] {
  if (io.kind === 'field') return [[io.field, result]];
  const o = result as Readonly<Record<string, unknown>>;
  return io.fields.map((f) => [f, o[f.name]]);
}

export function stageOf(
  module: RhiShaderModule,
  name: string,
  stage: CpuEntry['stage'],
  constants: Readonly<Record<string, number>> | undefined,
): Stage {
  const program = (module as CpuModule).program;
  const entry = program.entries[name];
  if (entry === undefined || entry.stage !== stage)
    throw new TypeError(`The CPU program has no ${stage} entry "${name}".`);
  if (entry.noCpu !== undefined)
    throw new TypeError(`The CPU tier does not run "${name}" yet: ${entry.noCpu}.`);
  if (program.code.F[entry.fn] === undefined)
    throw new TypeError(`The CPU program has no code for "${name}".`);
  const { code, workgroupZero } = program;
  if (constants === undefined || Object.keys(constants).length === 0)
    return { program, code, entry, name, workgroupZero };
  if (code.specialize === undefined)
    throw new TypeError(
      `The CPU program of "${name}" declares no override, and the pipeline sets ${Object.keys(constants).join(', ')}.`,
    );
  return {
    program,
    code: code.specialize(cpuOverrideValues(program.overrides, constants)),
    entry: { ...entry, ...shapeWith(entry, constants) },
    name,
    workgroupZero: zerosWith(program, entry, name, constants),
  };
}

type Constants = Readonly<Record<string, number>>;

const shapeWith = (entry: CpuEntry, constants: Constants): Pick<CpuEntry, 'workgroupSize'> =>
  entry.workgroupSize === undefined
    ? {}
    : { workgroupSize: specializedWorkgroupShape(entry, constants) };

function zerosWith(
  program: CpuProgram,
  entry: CpuEntry,
  name: string,
  constants: Constants,
): CpuProgram['workgroupZero'] {
  const memory: SpecializedEntry = {
    name,
    overrideValues: constants,
    workgroupVars: entry.workgroupVars ?? [],
    workgroupZero: program.workgroupZero as SpecializedEntry['workgroupZero'],
  };
  if (!resizesWorkgroupMemory(memory)) return program.workgroupZero;
  checkWorkgroupMemory(memory);
  return specializedZeros(memory);
}
