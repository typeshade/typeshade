import type { FuncDecl, StructDecl } from '../../ir/index.js';
import { entryIo, ioAttrOf } from '../../ir/entry-io.js';
import { glslVertexInputName } from '../../spelling-entry-io.js';
import { structByName } from './entry-builtins.js';
import { glslCannotSpell } from '../../reserved-words.js';
import { freshLocal } from './fresh-local.js';

export type InputSlot = { readonly param: string; readonly field?: string };

export const inputSlotKey = (slot: InputSlot): string =>
  slot.field === undefined ? slot.param : `${slot.param}.${slot.field}`;

export function inputSlots(
  f: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
): readonly (InputSlot & { readonly name: string })[] {
  const out: (InputSlot & { readonly name: string })[] = [];
  for (const p of f.params) {
    if (p.type.kind === 'struct') {
      for (const sf of structByName(structs, p.type.name).fields)
        if (ioAttrOf(sf).builtin === undefined)
          out.push({ param: p.name, field: sf.name, name: sf.name });
    } else if (ioAttrOf(p).builtin === undefined) out.push({ param: p.name, name: p.name });
  }
  return out;
}

export function entryVaryingNames(
  f: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
  stage: 'vertex' | 'fragment',
): readonly (string | undefined)[] {
  const io = entryIo(f, structs);
  return (stage === 'vertex' ? io.outputs : io.inputs).map((x) =>
    x.builtin === undefined ? x.name : undefined,
  );
}

export function allocateInputNames(
  f: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
  vertex: boolean,
  unavailable: readonly string[],
): ReadonlyMap<string, string> {
  if (!vertex) {
    const varyings = entryVaryingNames(f, structs, 'fragment').filter((n) => n !== undefined);
    return new Map(inputSlots(f, structs).map((slot, i) => [inputSlotKey(slot), varyings[i]!]));
  }
  const slots = inputSlots(f, structs).map((slot) => ({
    key: inputSlotKey(slot),
    wanted: glslVertexInputName(slot.name),
  }));
  const taken = new Set(unavailable);
  const out = new Map<string, string>();
  for (const { key, wanted } of slots) {
    if (taken.has(wanted) || glslCannotSpell(wanted)) continue;
    taken.add(wanted);
    out.set(key, wanted);
  }
  const reserved = [...taken, ...slots.map((s) => s.wanted)];
  for (const { key, wanted } of slots) {
    if (out.has(key)) continue;
    const name = freshLocal(wanted, reserved);
    reserved.push(name);
    out.set(key, name);
  }
  return out;
}

export function entryInputNames(
  f: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
  stage: 'vertex' | 'fragment',
  globals: ReadonlySet<string>,
): ReadonlyMap<string, string> {
  const vertexOutputs =
    stage === 'vertex' && f.ret.kind === 'struct'
      ? structByName(structs, f.ret.name)
          .fields.filter((sf) => !ioAttrOf(sf).builtin && ioAttrOf(sf).location !== undefined)
          .map((sf) => sf.name)
      : [];
  return allocateInputNames(
    f,
    structs,
    stage === 'vertex',
    stage === 'vertex' ? [...globals, ...vertexOutputs] : [],
  );
}
