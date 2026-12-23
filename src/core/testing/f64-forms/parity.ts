import { compileModuleJs } from '../../cpu-codegen.js';
import type { ModuleDecl } from '../../ir/index.js';
import { fp64Lower, type Fp64Flavor } from '../../passes/fp64-lower.js';
import { mulberry32 } from '../random-ir.js';
import { areNormalized, fromWords, toWords, type F64Form, type Value } from './form.js';

const PARAMETERS = [...'abcdefghijklmnop'];

type Compiled = Readonly<Record<string, (...args: readonly unknown[]) => unknown>>;
const compiled = (m: ModuleDecl): Compiled =>
  compileModuleJs(m, { precision: 'f32' }).fns as unknown as Compiled;

export function moduleOf(forms: readonly F64Form[]): ModuleDecl {
  const funcs = forms.map(({ name, params, ret, body }) => {
    const named = params.map((type, i) => ({ name: PARAMETERS[i]!, type }));
    const args = named.map((p) => ({ op: 'param' as const, ...p }));
    return { name, params: named, ret, body: body(args) };
  });
  return { consts: [], structs: [], bindings: [], funcs };
}

export function emulatedRun(
  m: ModuleDecl,
  flavor: Fp64Flavor,
  device: (lowered: ModuleDecl) => ModuleDecl = (lowered) => lowered,
) {
  const emulated = compiled(device(fp64Lower(m, { flavor })));
  return (name: string, ...args: readonly Value[]): readonly number[] => {
    const { params, ret } = m.funcs.find((f) => f.name === name)!;
    const words = args.map((arg, i) => toWords(params[i]!.type, arg));
    const result = emulated[name]!(...words);
    if (areNormalized(ret, result)) return fromWords(ret, result);
    throw new Error(
      `${flavor}: ${name} of ${JSON.stringify(args)} is no normalized pair: ${JSON.stringify(result)}`,
    );
  };
}

export function onDoubles(form: F64Form): (args: readonly Value[]) => readonly number[] {
  const run = compiled(moduleOf([form]))[form.name]!;
  return (args) => [run(...args)].flat().map(Number);
}

export interface Miss {
  readonly form: string;
  readonly args: readonly Value[];
  readonly got: number;
  readonly expected: number;
}

export function agrees({ within }: F64Form, got: number, expected: number): boolean {
  if (Number.isNaN(expected)) return Number.isNaN(got);
  if (within.kind === 'exact') return got === expected;
  const size = within.kind === 'relative' ? Math.abs(expected) : Math.max(1, Math.abs(expected));
  return Math.abs(got - expected) <= size * 2 ** -within.bits;
}

export function misses(
  forms: readonly F64Form[],
  flavor: Fp64Flavor,
  samples: number,
  device: (lowered: ModuleDecl) => ModuleDecl = (lowered) => lowered,
): readonly Miss[] {
  const emulated = emulatedRun(moduleOf(forms), flavor, device);
  return forms.flatMap((form) => {
    const reference = onDoubles(form);
    const random = mulberry32(form.name.length * 7919 + samples);
    const found: Miss[] = [];
    for (let k = 0; k < samples && found.length === 0; k++) {
      const args = form.sample(random);
      const got = emulated(form.name, ...args);
      reference(args).forEach((x, i) => {
        if (!agrees(form, got[i]!, x))
          found.push({ form: form.name, args, got: got[i]!, expected: x });
      });
    }
    return found.slice(0, 1);
  });
}
