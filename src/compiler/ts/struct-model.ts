import type ts from 'typescript';
import type { StructDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import type { UnionField } from './tagged/hierarchy.js';
import type { KeywordAccess } from './class-names/member-modifiers.js';

export type StructSpelling = 'class' | 'interface' | 'type';

export interface ContractMethod {
  readonly name: string;
  readonly arity: number;
  readonly params?: readonly (ShaderType | undefined)[];
  readonly ret?: ShaderType;
  readonly kind?: 'get' | 'set';
  readonly optional?: true;
}

export type CollectedStruct = {
  readonly contract?: readonly ContractMethod[];
  readonly decl: StructDecl;
  readonly unionFields?: readonly UnionField[];
  readonly packing: 'wgsl';
  readonly spelling: StructSpelling;
  readonly members?: ClassMembers;
  readonly namespace?: true;
  readonly bases?: readonly string[];
  readonly binding?: ReadonlyMap<string, ShaderType>;
  readonly abstract?: true;
  readonly classNode?: ts.ClassDeclaration;
  readonly privateFields?: ReadonlyMap<string, PrivateField>;
  readonly withheld?: ReadonlySet<string>;
  readonly withheldFunctions?: ReadonlySet<string>;
  readonly readonlyFields?: ReadonlyMap<string, ReadonlyOwner>;
  readonly restrictedFields?: ReadonlyMap<string, RestrictedField>;
  readonly staticHolder?: string;
};

export type ReadonlyOwner = ts.ClassLikeDeclaration | ts.InterfaceDeclaration | ts.TypeLiteralNode;

export interface RestrictedField {
  readonly access: KeywordAccess;
  readonly owner: ts.ClassLikeDeclaration;
}

export interface PrivateField {
  readonly written: string;
  readonly owner: ts.ClassLikeDeclaration;
}

export interface FieldInit {
  readonly name: string;
  readonly type: ShaderType;
  readonly init: ts.Expression;
  readonly typeArguments?: ReadonlyMap<string, ShaderType> | undefined;
}

export interface ClassMembers {
  readonly node: ts.ClassDeclaration;
  readonly methods: readonly ts.MethodDeclaration[];
  readonly accessors: readonly ts.AccessorDeclaration[];
  readonly ctor: ts.ConstructorDeclaration | undefined;
  readonly fieldInits: readonly FieldInit[];
  readonly paramProps: readonly string[];
}
