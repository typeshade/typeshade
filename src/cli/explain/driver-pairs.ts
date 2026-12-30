import { glslInterpolation } from '../../core/backends/glsl/entry-builtins.js';
import { entryIo, type IoField } from '../../core/ir/entry-io.js';
import { typeKey, type FuncDecl, type ModuleDecl, type ShaderType } from '../../core/ir/index.js';

const isInteger = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar !== 'f32') || (t.kind === 'vec' && t.elem !== 'f32');

function interpolationOf(field: IoField): string {
  try {
    return glslInterpolation(field.interpolate, isInteger(field.type));
  } catch {
    return field.interpolate!;
  }
}

const same = (a: IoField, b: IoField): boolean =>
  a.name === b.name &&
  a.location === b.location &&
  typeKey(a.type) === typeKey(b.type) &&
  interpolationOf(a) === interpolationOf(b);

export function readsInput(fragment: string, name: string): boolean {
  const word = String.raw`(?<![\w.])${name}\b`;
  if (!new RegExp(String.raw`^(?:\w+ )*in \w+ ${name};$`, 'm').test(fragment)) return true;
  return [...fragment.matchAll(new RegExp(word, 'g'))].length > 1;
}

export interface Pairs {
  inputsOf(fragment: FuncDecl): readonly IoField[];
  fits(vertex: FuncDecl, fragment: FuncDecl): boolean;
}

export function pairsOf(module: ModuleDecl, textOf: (fragment: FuncDecl) => string): Pairs {
  const structs = new Map(module.structs.map((s) => [s.name, s]));
  const authored = (fields: readonly IoField[]) => fields.filter((f) => f.builtin === undefined);
  const texts = new Map<string, string>();
  const reads = (fragment: FuncDecl, name: string): boolean => {
    if (!texts.has(fragment.name)) texts.set(fragment.name, textOf(fragment));
    return readsInput(texts.get(fragment.name)!, name);
  };
  const inputsOf = (fragment: FuncDecl) => authored(entryIo(fragment, structs).inputs);
  return {
    inputsOf,
    fits(vertex, fragment) {
      const written = authored(entryIo(vertex, structs).outputs);
      return inputsOf(fragment).every(
        (input) =>
          written.some((output) => same(output, input)) ||
          (written.every((output) => output.name !== input.name) && !reads(fragment, input.name)),
      );
    },
  };
}
