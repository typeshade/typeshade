import type { OneNumber } from './loop-bound/float-exact.js';
import type { AbstractConst, Carried } from './abstract-const/types.js';
import type { InferredValue } from './use-inference.js';
import type { ShaderType } from '../../core/ir/types.js';
import type { AddressSpace, Expr, StructField } from '../../core/ir/nodes.js';

export type BindingKind =
  'param' | 'local' | 'module' | 'binding' | 'override' | 'modvar' | 'extern';

export function readOnlyPhrase(kind: BindingKind): string {
  switch (kind) {
    case 'binding':
      return 'a read-only resource';
    case 'module':
      return 'a module const';
    case 'override':
      return 'an override constant, set by the pipeline';
    case 'modvar':
      return 'a module variable';
    case 'extern':
      return 'a global the host supplies, which a shader only reads';
    case 'param':
    case 'local':
      return 'declared with const';
    default: {
      const never: never = kind;
      throw new Error(`unhandled binding kind ${String(never)}`);
    }
  }
}

export interface SuperCtor {
  readonly fn: string;
  readonly type: ShaderType;
  readonly fields: readonly StructField[];
}

export interface Binding {
  readonly kind: BindingKind;
  readonly name: string;
  readonly type: ShaderType;
  readonly mutable: boolean;
  readonly constValue?: number | boolean | undefined;
  readonly oneNumber?: OneNumber | undefined;
  readonly abstract?: AbstractConst | undefined;
  readonly untypedInteger?: number | undefined;
  readonly untypedCounter?: { readonly exactInF32: boolean };
  readonly inferred?: InferredValue;
  readonly carries?: Carried;
  readonly indexConstValue?: number | undefined;
  readonly space?: AddressSpace | 'workgroup' | 'private';
  readonly aliasOf?: string;
  readonly toVar?: () => void;
  readonly valueExpr?: Expr;
  readonly irName?: string;
  readonly capture?: { readonly of: Binding; readonly byRef: () => void };
  readonly reference?: boolean;
  readonly temporary?: boolean;
  readonly keepsAbsent?: boolean;
  readonly namesAPlace?: boolean;
}

export const writeRules = (b: Binding): Binding => b.capture?.of ?? b;

export const keepsAbsent = (b: Binding): boolean =>
  b.keepsAbsent === true || (b.capture !== undefined && keepsAbsent(b.capture.of));

export type ValueFacts = Pick<Binding, 'constValue' | 'abstract' | 'inferred' | 'carries'>;

export const valueFactsOf = (b: Binding): ValueFacts => ({
  ...(b.constValue !== undefined && !b.mutable ? { constValue: b.constValue } : {}),
  ...(b.abstract !== undefined ? { abstract: b.abstract } : {}),
  ...(b.inferred !== undefined ? { inferred: b.inferred } : {}),
  ...(b.carries !== undefined ? { carries: b.carries } : {}),
});

export const capturedFactsOf = (of: Binding): ValueFacts & Pick<Binding, 'mutable'> => ({
  mutable: of.mutable,
  ...valueFactsOf(of),
});

export const irNameOf = (b: Binding): string => b.irName ?? b.name;

export const refusesWrite = (rules: Binding, through: boolean): boolean =>
  !rules.mutable || (!through && rules.toVar !== undefined);
