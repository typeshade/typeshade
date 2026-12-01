import type ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { CollectedStruct, FieldInit } from '../../struct-model.js';
import type { SuperCtor } from '../../context.js';

export interface Receiver {
  readonly type: ShaderType;
  readonly mode: 'param' | 'ctor' | 'inout';
  readonly fieldInits: readonly FieldInit[];
  readonly shown: string;
  readonly superCtor?: SuperCtor;
  readonly superMethods?: ReadonlyMap<string, string>;
  readonly paramProps?: readonly { readonly name: string; readonly type: ShaderType }[];
  readonly afterSuper?: {
    readonly paramProps: readonly { readonly name: string; readonly type: ShaderType }[];
    readonly fieldInits: readonly FieldInit[];
  };
  readonly afterBody?: readonly FieldInit[];
  readonly ownInits?: readonly FieldInit[];
}

export type MemberFunction = ts.MethodDeclaration | ts.AccessorDeclaration;

export interface ClassFunction {
  readonly stub: FuncDecl;
  readonly kind: 'method' | 'static' | 'ctor';
  readonly struct: CollectedStruct;
  readonly shown: string;
  readonly node: MemberFunction | ts.ConstructorDeclaration | undefined;
  readonly receiver: Receiver | undefined;
  readonly mutates: boolean;
  readonly member?: string;
  readonly accessor?: 'get' | 'set';
  readonly staticOwner?: string;
  readonly staticSuper?: ReadonlyMap<string, string>;
  readonly inherited?: true;
  readonly returnsThis?: true;
  readonly infers?: true;
  readonly valueFromGetter?: true;
  readonly takesFunctions?: ReadonlySet<number>;
}
