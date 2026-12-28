// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import type { StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';
import { identityKey } from '../optional/logical-key.js';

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

let functionValues = new Map<string, FunctionValueEntry>();

const SIGNATURE = Symbol('function signature');
type FunctionValueType = ShaderType & { readonly [SIGNATURE]?: FunctionSignature };

export function inFunctionValueRun<T>(compile: () => T): T {
  const enclosing = functionValues;
  functionValues = new Map();
  try {
    return compile();
  } finally {
    functionValues = enclosing;
  }
}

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

export function functionValueStructName({
  params,
  ret,
  omittable,
  rest,
}: FunctionSignature): string {
  const keyOf = (t: ShaderType): string => (t.kind === 'struct' ? t.name : typeKey(t));
  const omitted = omittable?.some(Boolean)
    ? [`o${omittable.map((o) => (o ? '1' : '0')).join('')}`]
    : [];
  const restKeys = rest === undefined ? [] : ['rest', keyOf(rest)];
  return `${PREFIX}${[...params.map(keyOf), keyOf(ret), ...omitted, ...restKeys]
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+$/, '')}`;
}

export function functionValueT(signature: FunctionSignature): ShaderType {
  const key = signatureKey(signature);
  const readable = functionValueStructName(signature);
  let name = readable;
  for (let i = 1; (functionValues.get(name)?.key ?? key) !== key; i++) {
    name = `${readable}_${String(i)}`;
  }
  if (!functionValues.has(name)) {
    functionValues.set(name, {
      key,
      signature,
      decl: { name, fields: [{ name: 'tag', type: u32T }] },
    });
  }
  return { kind: 'struct', name, [SIGNATURE]: signature } as FunctionValueType;
}

export function functionValueSignature(t: ShaderType | undefined): FunctionSignature | undefined {
  if (t?.kind !== 'struct') return undefined;
  return (t as FunctionValueType)[SIGNATURE] ?? functionValues.get(t.name)?.signature;
}

export const isFunctionValue = (t: ShaderType | undefined): boolean =>
  functionValueSignature(t) !== undefined;

export function functionValueNames(): readonly string[] {
  return [...functionValues.keys()];
}

export function setFunctionValueSlots(name: string, slots: readonly ShaderType[]): void {
  const entry = functionValues.get(name);
  if (entry === undefined) return;
  functionValues.set(name, {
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
  return functionValues.get(name)?.decl;
}

export function collectFunctionValueNames(t: ShaderType, out: Set<string>): void {
  if (t.kind === 'struct' && functionValues.has(t.name)) out.add(t.name);
  else if (t.kind === 'array') collectFunctionValueNames(t.elem, out);
}
