import type { StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT, typeKey } from '../../../core/ir/types.js';
import { generatedTypeName, typeNameText } from '../generated-type-name.js';
import { LOGICAL_OPTIONAL, logicalTypeKey } from './logical-type.js';
import type { Absence, OptionalType } from './logical-type.js';
import { runTable } from '../type-names/run-table.js';
import { collectUnionNames, unionDeclOf } from '../union/registry.js';
import {
  byNameAlone,
  collectFunctionValueNames,
  functionValueDeclOf,
} from '../function-values/registry.js';
import { identityKey } from './logical-key.js';

export { logicalTypeKey };
export type { Absence };

const PREFIX = '__opt_';

export function optionalAbsence(t: ShaderType | undefined): Absence | undefined {
  if (t === undefined) return undefined;
  return (
    (t as OptionalType)[LOGICAL_OPTIONAL]?.absence ??
    (t.kind === 'struct' && OPTIONALS.has(t.name)
      ? t.name.startsWith('__opt3_')
        ? 3
        : 1
      : undefined)
  );
}

const OPTIONALS = runTable<{
  readonly key: string;
  readonly inner: ShaderType;
  readonly decl: StructDecl;
}>(true);

export function optionalStructName(inner: ShaderType): string {
  return generatedTypeName(PREFIX, [typeNameText(inner)]);
}

function physicalPayload(type: ShaderType): ShaderType {
  if (type.kind === 'array') return { ...type, elem: physicalPayload(type.elem) };
  if (type.kind === 'struct' && isOptional(type)) return { kind: 'struct', name: type.name };
  return { ...byNameAlone(type) };
}

export function optionalT(inner: ShaderType, absence: Absence = 1): ShaderType {
  const readable = optionalStructName(inner).replace(PREFIX, absence === 3 ? '__opt3_' : PREFIX);
  const value = physicalPayload(inner);
  const key = `${value.kind} ${typeKey(value)}`;
  const name = OPTIONALS.add(readable, key, (own) => ({
    key,
    inner: value,
    decl: {
      name: own,
      fields: [
        { name: 'value', type: value },
        { name: 'present', type: boolT },
        ...(absence === 3 ? [{ name: 'isNull', type: boolT }] : []),
      ],
    },
  }));
  const readByName =
    absence === 1 &&
    identityKey(inner) === typeKey(inner) &&
    byNameAlone(inner) === inner &&
    OPTIONALS.isFirst(name, key);
  if (readByName) return { kind: 'struct', name };
  return { kind: 'struct', name, [LOGICAL_OPTIONAL]: { inner, absence } } as OptionalType;
}

export function optionalInner(t: ShaderType | undefined): ShaderType | undefined {
  if (t === undefined || t.kind !== 'struct') return undefined;
  return (t as OptionalType)[LOGICAL_OPTIONAL]?.inner ?? OPTIONALS.get(t.name)?.inner;
}

export const isOptional = (t: ShaderType | undefined): boolean => optionalInner(t) !== undefined;

export function optionalDeclOf(name: string): StructDecl | undefined {
  return OPTIONALS.get(name)?.decl ?? unionDeclOf(name) ?? functionValueDeclOf(name);
}

export function mayBeOptional(inner: ShaderType): boolean {
  switch (inner.kind) {
    case 'scalar':
    case 'f64':
    case 'vec64':
    case 'vec':
    case 'mat':
      return true;
    case 'array':
      return inner.size !== undefined && (isOptional(inner.elem) || mayBeOptional(inner.elem));
    case 'struct':
      return !isOptional(inner);
    default:
      return false;
  }
}

export function collectOptionalNames(t: ShaderType, out: Set<string>): void {
  if (t.kind === 'struct' && OPTIONALS.has(t.name)) {
    collectOptionalNames(optionalInner(t)!, out);
    out.add(t.name);
  } else if (t.kind === 'array') collectOptionalNames(t.elem, out);
  collectUnionNames(t, out);
  collectFunctionValueNames(t, out);
}
