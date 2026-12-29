import type { SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import { setFunctionValueSlots, functionValueNames, isFunctionValue } from './registry.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface CaptureSlot {
  readonly type: ShaderType;
  readonly cell?: ShaderType;
}

type Shapes = Map<string, readonly CaptureSlot[]>;
type Table = WeakMap<SourceFile, Map<string, Shapes>>;

export interface OwnTypes {
  readonly params: readonly ShaderType[];
  readonly ret: ShaderType;
}

const ownTypes = fileRunTable<Map<string, OwnTypes>>();

export function noteOwnTypes(sourceFile: SourceFile, name: string, types: OwnTypes): void {
  const byName = ownTypes.get(sourceFile) ?? new Map<string, OwnTypes>();
  ownTypes.set(sourceFile, byName.set(name, types));
}

export const ownTypesOf = (sourceFile: SourceFile, name: string): OwnTypes | undefined =>
  ownTypes.get(sourceFile)?.get(name);

const known: Table = fileRunTable();
const wanted: Table = fileRunTable();

function membersIn(table: Table, sourceFile: SourceFile, structName: string): Shapes {
  const byStruct = table.get(sourceFile) ?? new Map<string, Shapes>();
  table.set(sourceFile, byStruct);
  const names = byStruct.get(structName) ?? new Map<string, readonly CaptureSlot[]>();
  byStruct.set(structName, names);
  return names;
}

const keyOf = (c: CaptureSlot): string =>
  `${typeKey(c.type)}/${c.cell === undefined ? '' : typeKey(c.cell)}`;

const sameShape = (a: readonly CaptureSlot[], b: readonly CaptureSlot[]): boolean =>
  a.length === b.length && a.every((c, i) => keyOf(c) === keyOf(b[i]!));

export const functionValueCaptures = (
  sourceFile: SourceFile,
  structName: string,
  functionName: string,
): readonly CaptureSlot[] => membersIn(known, sourceFile, structName).get(functionName) ?? [];

export const functionValueMembers = (
  sourceFile: SourceFile,
  structName: string,
): readonly string[] => [...membersIn(known, sourceFile, structName).keys()].sort();

export const isChosenFunction = (sourceFile: SourceFile, type: ShaderType): boolean =>
  isFunctionValue(type) &&
  functionValueMembers(sourceFile, (type as { name: string }).name).length > 1;

const asks = fileRunTable<Set<string>>();
const dropped = fileRunTable<Set<string>>();

function askedNow(sourceFile: SourceFile): Set<string> {
  const names = asks.get(sourceFile) ?? new Set<string>();
  asks.set(sourceFile, names);
  return names;
}

export function wantFunctionValue(
  sourceFile: SourceFile,
  structName: string,
  functionName: string,
  captured: readonly CaptureSlot[] = [],
): void {
  askedNow(sourceFile).add(`${structName}/${functionName}`);
  const have = membersIn(known, sourceFile, structName).get(functionName);
  if (have !== undefined && sameShape(have, captured)) return;
  membersIn(wanted, sourceFile, structName).set(functionName, captured);
}

export function heldSlotTypes(sourceFile: SourceFile, structName: string): readonly ShaderType[] {
  const recorded = [known, wanted].flatMap((table) => [
    ...membersIn(table, sourceFile, structName).values(),
  ]);
  return recorded.flatMap((shape) => shape.map((slot) => slot.type));
}

export interface SlotLayout {
  readonly slots: readonly ShaderType[];
  readonly of: ReadonlyMap<string, readonly number[]>;
}

export function slotLayoutOf(sourceFile: SourceFile, structName: string): SlotLayout {
  const shapes = membersIn(known, sourceFile, structName);
  const slots: ShaderType[] = [];
  const of = new Map<string, number[]>();
  for (const name of [...shapes.keys()].sort()) {
    const taken = new Set<number>();
    const mine: number[] = [];
    for (const { type } of shapes.get(name)!) {
      let at = slots.findIndex((s, i) => !taken.has(i) && typeKey(s) === typeKey(type));
      if (at < 0) at = slots.push(type) - 1;
      taken.add(at);
      mine.push(at);
    }
    of.set(name, mine);
  }
  return { slots, of };
}

export interface PassOutcome {
  readonly made: ReadonlySet<string>;
  readonly isRefused: boolean;
}

function dropMembersLeftBehind(sourceFile: SourceFile, { made, isRefused }: PassOutcome): boolean {
  const asked = askedNow(sourceFile);
  const before = dropped.get(sourceFile) ?? new Set<string>();
  dropped.set(sourceFile, before);
  let changed = false;
  for (const [structName, members] of known.get(sourceFile) ?? []) {
    const idOf = (name: string): string => `${structName}/${name}`;
    const isLive = (name: string): boolean => made.has(name) || asked.has(idOf(name));
    const names = [...members.keys()];
    if (isRefused && !names.some(isLive)) continue;
    for (const name of names) {
      if (isLive(name) || before.has(idOf(name))) continue;
      before.add(idOf(name));
      members.delete(name);
      changed = true;
    }
  }
  return changed;
}

export const forgetAskedMembers = (sourceFile: SourceFile): void => askedNow(sourceFile).clear();

export function settleFunctionValues(sourceFile: SourceFile, outcome: PassOutcome): boolean {
  const byStruct = wanted.get(sourceFile);
  wanted.delete(sourceFile);
  let changed = false;
  for (const [structName, names] of byStruct ?? []) {
    const members = membersIn(known, sourceFile, structName);
    for (const [n, shape] of names) {
      const have = members.get(n);
      if (have === undefined || !sameShape(have, shape)) changed = true;
      members.set(n, shape);
    }
  }
  if (dropMembersLeftBehind(sourceFile, outcome)) changed = true;
  for (const structName of functionValueNames()) {
    setFunctionValueSlots(structName, slotLayoutOf(sourceFile, structName).slots);
  }
  return changed;
}

export function forgetFunctionValueMembers(sourceFile: SourceFile): void {
  known.delete(sourceFile);
  wanted.delete(sourceFile);
}

export function functionValueTag(
  sourceFile: SourceFile,
  structName: string,
  functionName: string,
): number {
  return Math.max(0, functionValueMembers(sourceFile, structName).indexOf(functionName));
}

const helpers = fileRunTable<Map<string, string>>();

export function nameHelper(sourceFile: SourceFile, helper: string, shown: string): void {
  const names = helpers.get(sourceFile) ?? new Map<string, string>();
  helpers.set(sourceFile, names.set(helper, shown));
}

export const shownCallee = (sourceFile: SourceFile, name: string): string =>
  helpers.get(sourceFile)?.get(name) ?? name;
