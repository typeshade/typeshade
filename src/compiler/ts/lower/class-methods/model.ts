import type {
  AccessorDeclaration,
  ClassLikeDeclaration,
  ConstructorDeclaration,
  Expression,
} from 'typescript/ast';
import { isClassLikeDeclaration, isParenthesizedExpression } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { CollectedStruct, FieldInit } from '../../struct-model.js';
import type { SuperCtor } from '../../context.js';
import type { ClassMethod } from '../../struct-model.js';
import { memberSiteOf } from '../../structs/field-function.js';

export interface Receiver {
  readonly type: ShaderType;
  readonly mode: 'param' | 'ctor' | 'inout';
  readonly fieldInits: readonly FieldInit[];
  readonly shown: string;
  readonly superCtor?: SuperCtor;
  readonly superMethods?: ReadonlyMap<string, string> | undefined;
  readonly paramProps?: readonly { readonly name: string; readonly type: ShaderType }[];
  readonly afterSuper?: {
    readonly mixed: readonly FieldInit[];
    readonly paramProps: readonly { readonly name: string; readonly type: ShaderType }[];
    readonly fieldInits: readonly FieldInit[];
  };
  readonly afterBody?: readonly FieldInit[];
  readonly ownInits?: readonly FieldInit[];
}

export interface ConstructionSite {
  readonly chain: readonly CollectedStruct[];
  readonly level: number;
  readonly ownerLevel: number;
  readonly startLevel: number;
  readonly isBuilt: boolean;
}

export type MemberFunction = ClassMethod | AccessorDeclaration;

export interface ClassFunction {
  readonly stub: FuncDecl;
  readonly kind: 'method' | 'static' | 'ctor';
  readonly struct: CollectedStruct;
  readonly shown: string;
  readonly node: MemberFunction | ConstructorDeclaration | undefined;
  readonly receiver: Receiver | undefined;
  readonly mutates: boolean;
  readonly member?: string;
  readonly accessor?: 'get' | 'set';
  readonly staticOwner?: string;
  readonly staticSuper?: ReadonlyMap<string, string>;
  readonly inherited?: true;
  readonly constructs?: ConstructionSite;
  readonly returnsThis?: true;
  readonly infers?: true;
  readonly valueFromGetter?: true;
  readonly takesFunctions?: ReadonlySet<number>;
  readonly typeArguments?: ReadonlyMap<string, ShaderType> | undefined;
}

export const methodFnName = (struct: string, member: string): string => `${struct}_${member}`;

export const ctorFnName = (struct: string): string => `${struct}_new`;

export const superFnName = (struct: string, base: string, member: string): string =>
  `${struct}_super_${base}_${member}`;

export const registry = new WeakMap<FuncDecl, ClassFunction>();

export const collided = new WeakSet<FuncDecl>();

export const isCollidedFunction = (decl: FuncDecl): boolean => collided.has(decl);

export const classFunctionOf = (decl: FuncDecl): ClassFunction | undefined => registry.get(decl);

const copiedFrom = new WeakMap<FuncDecl, FuncDecl>();

export const memberCopySource = (decl: FuncDecl): FuncDecl | undefined => copiedFrom.get(decl);

export function copyOf(copy: FuncDecl, source: FuncDecl): FuncDecl {
  copiedFrom.set(copy, source);
  return copy;
}

export function registerClassCopy(copy: FuncDecl, cf: ClassFunction, writes: boolean): void {
  copyOf(copy, cf.stub);
  const receiver: Receiver | undefined =
    cf.receiver === undefined || cf.receiver.mode === 'ctor'
      ? cf.receiver
      : { ...cf.receiver, mode: writes ? 'inout' : 'param' };
  const made: ClassFunction = { ...cf, stub: copy, mutates: writes, receiver };
  delete (made as { takesFunctions?: unknown }).takesFunctions;
  registry.set(copy, made);
}

export function unparen(e: Expression): Expression {
  return isParenthesizedExpression(e) ? unparen(e.expression) : e;
}

export const MISSING_HALF = '';

export const superShadowKey = (kind: string, member: string): string =>
  `shadowed ${kind} ${member}`;

export const superFieldKey = (member: string): string => `field ${member}`;

export const superReplacedKey = (member: string): string => `replaced ${member}`;

export const NO_SUPER =
  '"super" names the class above the one whose body it is written in; a top-level function has none.';

export function declaringClassOf(cf: ClassFunction): ClassLikeDeclaration | undefined {
  const owner = cf.node === undefined ? undefined : memberSiteOf(cf.node).parent;
  return owner !== undefined && isClassLikeDeclaration(owner) ? owner : undefined;
}
