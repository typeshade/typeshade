import type { ShaderType } from '../../../ir/types.js';
import { shown } from '../refusal.js';
import type { Loss } from './flow.js';

function holderOf(t: ShaderType): string {
  if (t.kind === 'storage-texture') return 'a storage texture';
  if (t.kind !== 'struct') return `an ${shown(t)}`;
  if (t.name.startsWith('__opt')) return 'an optional value';
  return /^(Shape|ObjectLiteral)_/.test(t.name) ? 'an object' : `an object of type ${shown(t)}`;
}

const variableOf = (name: string): string =>
  /^#?cells[_:]/.test(name)
    ? 'a variable that a function value shares'
    : `"${name}", a module variable or a binding`;

export const lostInConversion = (fn: string, from: ShaderType, to: ShaderType): Loss => ({
  sentence: `"${fn}" converts a value that depends on the parameter from ${shown(from)} to ${shown(to)}`,
});

export const lostInBits = (fn: string, reader: string): Loss => ({
  sentence: `"${fn}" reads the bits of a value that depends on the parameter with ${reader}()`,
  insteadWrite:
    'write that step with f32 arithmetic, or put it in a function of its own and give that function an adjoint in opts.custom of reverse mode',
});

export const lostInHolder = (fn: string, holder: ShaderType): Loss => ({
  sentence: `"${fn}" reads a value that depends on the parameter from ${holderOf(holder)}`,
  insteadWrite: 'pass that number to a function by itself and return it as the whole result of one',
});

export const lostInArgument = (fn: string, callee: string, holder: ShaderType): Loss => ({
  sentence: `"${fn}" passes ${holderOf(holder)} with a value that depends on the parameter to ${callee}()`,
  insteadWrite: 'use that value itself in place of the one that is read back',
});

export const lostInSharedVariable = (fn: string, name: string): Loss => ({
  sentence: `"${fn}" reads a value that depends on the parameter from ${variableOf(name)}`,
  insteadWrite: 'pass that value as an argument and return it',
});

export const lostByReference = (fn: string, callee: string, param: string): Loss => ({
  sentence: `"${fn}" calls "${callee}", which writes "${param}" by reference, and that value depends on the parameter`,
  insteadWrite: `return the new value from "${callee}" and assign it`,
});
