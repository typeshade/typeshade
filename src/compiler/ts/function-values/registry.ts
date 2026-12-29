// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import type { StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { u32T } from '../../../core/ir/types.js';
import { generatedTypeName, logicalTypeNameText } from '../generated-type-name.js';
import { identityKey } from '../optional/logical-key.js';
import { runTable } from '../type-names/run-table.js';

const PREFIX = '__fn_';

export interface FunctionSignature {
  readonly params: readonly ShaderType[];
  readonly ret: ShaderType;
  readonly omittable?: readonly boolean[];
  readonly rest?: ShaderType;
}

interface FunctionValueEntry {
  readonly key: string;
  readonly signature: FunctionSignature;
  readonly decl: StructDecl;
}

const FUNCTION_VALUES = runTable<FunctionValueEntry>(false);

const SIGNATURE = Symbol('function signature');
type FunctionValueType = ShaderType & { readonly [SIGNATURE]?: FunctionSignature };

export function byNameAlone(t: ShaderType): ShaderType {
  if (t.kind === 'array') {
    const elem = byNameAlone(t.elem);
    return elem === t.elem ? t : { ...t, elem };
  }
  return (t as FunctionValueType)[SIGNATURE] === undefined || t.kind !== 'struct'
    ? t
    : { kind: 'struct', name: t.name };
}

function signatureKey({ params, ret, omittable, rest }: FunctionSignature): string {
  return JSON.stringify([
    params.map(identityKey),
    identityKey(ret),
    params.map((_, i) => omittable?.[i] === true),
    rest === undefined ? null : identityKey(rest),
  ]);
}

export function functionValueStructName(signature: FunctionSignature): string {
  const omitted = signature.omittable?.some(Boolean)
    ? [`o${signature.omittable.map((o) => (o ? '1' : '0')).join('')}`]
    : [];
  const rest = signature.rest === undefined ? [] : ['rest', logicalTypeNameText(signature.rest)];
  return generatedTypeName(PREFIX, [
    ...signature.params.map(logicalTypeNameText),
    logicalTypeNameText(signature.ret),
    ...omitted,
    ...rest,
  ]);
}

export function functionValueT(signature: FunctionSignature): ShaderType {
  const key = signatureKey(signature);
  const name = FUNCTION_VALUES.add(functionValueStructName(signature), key, (own) => ({
    key,
    signature,
    decl: { name: own, fields: [{ name: 'tag', type: u32T }] },
  }));
  return { kind: 'struct', name, [SIGNATURE]: signature } as FunctionValueType;
}

export function functionValueSignature(t: ShaderType | undefined): FunctionSignature | undefined {
  if (t?.kind !== 'struct') return undefined;
  return (t as FunctionValueType)[SIGNATURE] ?? FUNCTION_VALUES.get(t.name)?.signature;
}

export const isFunctionValue = (t: ShaderType | undefined): boolean =>
  functionValueSignature(t) !== undefined;

export function functionValueNames(): readonly string[] {
  return FUNCTION_VALUES.names();
}

export function setFunctionValueSlots(name: string, slots: readonly ShaderType[]): void {
  const entry = FUNCTION_VALUES.get(name);
  if (entry === undefined) return;
  FUNCTION_VALUES.replace(name, {
    ...entry,
    decl: {
      name,
      fields: [
        { name: 'tag', type: u32T },
        ...slots.map((type, i) => ({ name: `c${String(i)}`, type })),
      ],
    },
  });
}

export function functionValueDeclOf(name: string): StructDecl | undefined {
  return FUNCTION_VALUES.get(name)?.decl;
}

export function collectFunctionValueNames(t: ShaderType, out: Set<string>): void {
  if (t.kind === 'struct' && FUNCTION_VALUES.has(t.name)) out.add(t.name);
  else if (t.kind === 'array') collectFunctionValueNames(t.elem, out);
}
