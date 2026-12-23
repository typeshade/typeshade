// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import type { StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey, u32T } from '../../../core/ir/types.js';

const PREFIX = '__fn_';

export interface FunctionSignature {
  readonly params: readonly ShaderType[];
  readonly ret: ShaderType;
  readonly omittable?: readonly boolean[];
  readonly rest?: ShaderType;
}

interface FunctionValueEntry {
  readonly signature: FunctionSignature;
  readonly decl: StructDecl;
}

const FUNCTION_VALUES = new Map<string, FunctionValueEntry>();

export function functionValueStructName(signature: FunctionSignature): string {
  const keyOf = (t: ShaderType): string => (t.kind === 'struct' ? t.name : typeKey(t));
  const omitted = signature.omittable?.some(Boolean)
    ? [`o${signature.omittable.map((o) => (o ? '1' : '0')).join('')}`]
    : [];
  const rest = signature.rest === undefined ? [] : ['rest', keyOf(signature.rest)];
  return `${PREFIX}${[...signature.params.map(keyOf), keyOf(signature.ret), ...omitted, ...rest]
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+$/, '')}`;
}

export function functionValueT(signature: FunctionSignature): ShaderType {
  const name = functionValueStructName(signature);
  if (!FUNCTION_VALUES.has(name)) {
    FUNCTION_VALUES.set(name, {
      signature,
      decl: { name, fields: [{ name: 'tag', type: u32T }] },
    });
  }
  return { kind: 'struct', name };
}

export function functionValueSignature(t: ShaderType | undefined): FunctionSignature | undefined {
  return t?.kind === 'struct' ? FUNCTION_VALUES.get(t.name)?.signature : undefined;
}

export const isFunctionValue = (t: ShaderType | undefined): boolean =>
  functionValueSignature(t) !== undefined;

export function functionValueNames(): readonly string[] {
  return [...FUNCTION_VALUES.keys()];
}

export function setFunctionValueSlots(name: string, slots: readonly ShaderType[]): void {
  const entry = FUNCTION_VALUES.get(name);
  if (entry === undefined) return;
  FUNCTION_VALUES.set(name, {
    signature: entry.signature,
    decl: {
      name,
      fields: [
        { name: 'tag', type: u32T },
        ...slots.map((type, i) => ({ name: `c${String(i)}`, type })),
      ],
    },
  });
}

export function forgetFunctionValueSlots(): void {
  for (const name of FUNCTION_VALUES.keys()) setFunctionValueSlots(name, []);
}

export function functionValueDeclOf(name: string): StructDecl | undefined {
  return FUNCTION_VALUES.get(name)?.decl;
}

export function collectFunctionValueNames(t: ShaderType, out: Set<string>): void {
  if (t.kind === 'struct' && FUNCTION_VALUES.has(t.name)) out.add(t.name);
  else if (t.kind === 'array') collectFunctionValueNames(t.elem, out);
}
