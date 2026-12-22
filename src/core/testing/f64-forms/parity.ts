import { compileModuleJs } from '../../cpu-codegen.js';
import type { ModuleDecl } from '../../ir/index.js';
import { fp64Lower, type Fp64Flavor } from '../../passes/fp64-lower.js';
import { mulberry32 } from '../random-ir.js';
import { fromWords, toWords, type F64Form, type Value } from './form.js';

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

export interface Miss {
  readonly form: string;
  readonly args: readonly Value[];
  readonly got: number;
  readonly expected: number;
}

function agrees({ within }: F64Form, got: number, expected: number): boolean {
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
  const source = moduleOf(forms);
  const reference = compiled(source);
  const emulated = compiled(device(fp64Lower(source, { flavor })));
  return forms.flatMap((form) => {
    const random = mulberry32(form.name.length * 7919 + samples);
    const found: Miss[] = [];
    for (let k = 0; k < samples && found.length === 0; k++) {
      const args = form.sample(random);
      const expected = [reference[form.name]!(...args)].flat().map(Number);
      const words = args.map((arg, i) => toWords(form.params[i]!, arg));
      const got = fromWords(form.ret, emulated[form.name]!(...words));
      expected.forEach((x, i) => {
        if (!agrees(form, got[i]!, x))
          found.push({ form: form.name, args, got: got[i]!, expected: x });
      });
    }
    return found.slice(0, 1);
  });
}
