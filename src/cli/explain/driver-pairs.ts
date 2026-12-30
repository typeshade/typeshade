import { entryIo, type IoField } from '../../core/ir/entry-io.js';
import { typeKey, type FuncDecl, type ModuleDecl } from '../../core/ir/index.js';
import {
  canonicalInterpolation,
  emittedInterpolation,
} from '../../core/passes/varying-interpolate.js';

const interpolationOf = (field: IoField): string =>
  canonicalInterpolation(emittedInterpolation(field));

const samePlace = (a: IoField, b: IoField): boolean =>
  a.name === b.name && a.location === b.location && typeKey(a.type) === typeKey(b.type);

const same = (a: IoField, b: IoField): boolean =>
  samePlace(a, b) && interpolationOf(a) === interpolationOf(b);

const placeOf = (field: IoField): string => `"${field.name}" (location ${String(field.location)})`;

const DECLARED_INPUT = /^(?:\w+ )*in \w+ (\w+);$/gm;

function readsInput(fragment: string, index: number, inputs: number): boolean {
  const declared = [...fragment.matchAll(DECLARED_INPUT)].map(([, name]) => name!);
  if (declared.length !== inputs) return true;
  const word = new RegExp(String.raw`(?<![\w.])${declared[index]!}\b`, 'g');
  return [...fragment.matchAll(word)].length > 1;
}

export interface Pairs {
  inputsOf(fragment: FuncDecl): readonly IoField[];
  outputsOf(vertex: FuncDecl): readonly IoField[];
  fits(vertex: FuncDecl, fragment: FuncDecl): boolean;
  readBy(fragment: FuncDecl): readonly string[];
  otherInterpolation(vertex: FuncDecl, fragment: FuncDecl): readonly string[] | undefined;
}

export function pairsOf(module: ModuleDecl, textOf: (fragment: FuncDecl) => string): Pairs {
  const structs = new Map(module.structs.map((s) => [s.name, s]));
  const authored = (fields: readonly IoField[]) => fields.filter((f) => f.builtin === undefined);
  const inputsOf = (fragment: FuncDecl) => authored(entryIo(fragment, structs).inputs);
  const outputsOf = (vertex: FuncDecl) => authored(entryIo(vertex, structs).outputs);
  const read = new Map<string, readonly IoField[]>();
  const readInputs = (fragment: FuncDecl): readonly IoField[] => {
    const known = read.get(fragment.name);
    if (known !== undefined) return known;
    const text = textOf(fragment);
    const inputs = inputsOf(fragment);
    const found = inputs.filter((_, i) => readsInput(text, i, inputs.length));
    read.set(fragment.name, found);
    return found;
  };
  const fitsBy = (
    vertex: FuncDecl,
    fragment: FuncDecl,
    agree: (output: IoField, input: IoField) => boolean,
  ): boolean => {
    const written = outputsOf(vertex);
    return inputsOf(fragment).every(
      (input) =>
        written.some((output) => agree(output, input)) ||
        (written.every((output) => output.name !== input.name) &&
          !readInputs(fragment).some((f) => f.name === input.name)),
    );
  };
  return {
    inputsOf,
    outputsOf,
    fits: (vertex, fragment) => fitsBy(vertex, fragment, same),
    readBy: (fragment) => readInputs(fragment).map(placeOf),
    otherInterpolation(vertex, fragment) {
      if (!fitsBy(vertex, fragment, samePlace)) return undefined;
      const inputs = inputsOf(fragment);
      return outputsOf(vertex).flatMap((output) =>
        inputs
          .filter((input) => samePlace(output, input) && !same(output, input))
          .map(
            (input) =>
              `${placeOf(input)} leaves with "${interpolationOf(output)}" and enters with ` +
              `"${interpolationOf(input)}"`,
          ),
      );
    },
  };
}
