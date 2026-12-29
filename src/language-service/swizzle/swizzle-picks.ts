import { fieldLanes } from '../../core/ir/lanes.js';
import type { Node } from 'typescript/ast';
import { isObjectType, isUnionType, TypeFlags, type Symbol, type Type } from 'typescript/sync';
import { isReadView } from '../hover/read-view.js';
import type { ProgramView } from '../session/program-view.js';
import { isPickName, receiverNodeOf, type PickName } from './pick-names.js';
import { vectorOfType } from './vector-of-type.js';

export interface PickPart {
  readonly type: Type;
  readonly property: Symbol;
  readonly vector: string | undefined;
}

function declaresPick(vector: string, letters: string): boolean {
  const width = Number(vector['vec'.length]);
  return fieldLanes(letters).every((lane) => lane < width);
}

function memberTypesOf(view: ProgramView, type: Type): readonly Type[] {
  if (isUnionType(type)) return type.getTypes().flatMap((member) => memberTypesOf(view, member));
  if (type.flags & (TypeFlags.Undefined | TypeFlags.Null)) return [];
  if (isObjectType(type)) return [type];
  const apparent = view.checker.getApparentType(type);
  return apparent.id === type.id ? [type] : memberTypesOf(view, apparent);
}

function partsOf(view: ProgramView, receiver: Type, name: PickName): readonly PickPart[] {
  const parts = memberTypesOf(view, receiver).flatMap((type): PickPart[] => {
    const property = view.checker.getPropertyOfType(type, name.text);
    if (property === undefined) return [];
    const vector = vectorOfType(view, type, name);
    return [
      { type, property, vector: vector && declaresPick(vector, name.text) ? vector : undefined },
    ];
  });
  return parts.some((part) => part.vector !== undefined) ? parts : [];
}

export function pickPartsOf(
  view: ProgramView,
  names: readonly PickName[],
): readonly (readonly PickPart[])[] {
  const receivers = names.map(receiverNodeOf);
  const types = view.checker.getTypeAtLocation(receivers.filter((node) => node !== undefined));
  const found = new Map<string, readonly PickPart[]>();
  let next = 0;
  return names.map((name, index) => {
    if (receivers[index] === undefined) return [];
    const type = types[next++]!;
    const key = `${String(type.id)}.${name.text}`;
    const parts = found.get(key) ?? partsOf(view, type, name);
    found.set(key, parts);
    return parts;
  });
}

export function pickPartsAt(view: ProgramView, node: Node): readonly PickPart[] {
  return isPickName(node) && receiverNodeOf(node) !== undefined
    ? pickPartsOf(view, [node])[0]!
    : [];
}

export function pickLineName(view: ProgramView, node: Node, symbol: Symbol): string | undefined {
  if (!isPickName(node) || symbol.declarations.length > 0) return undefined;
  const [part, ...others] = pickPartsAt(view, node);
  if (part?.vector === undefined || others.length > 0) return undefined;
  const isAuthorsMapping = part.type.isMappedType() && !isReadView(part.type);
  return isAuthorsMapping ? undefined : `${part.vector}.${part.property.name}`;
}
