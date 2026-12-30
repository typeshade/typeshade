import type {
  AccessorDeclaration,
  ArrowFunction,
  ClassDeclaration,
  ClassExpression,
  ClassLikeDeclaration,
  ConstructorDeclaration,
  Expression,
  FunctionExpression,
  InterfaceDeclaration,
  MethodDeclaration,
  ObjectLiteralExpression,
  TypeLiteralNode,
} from 'typescript/ast';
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
  readonly classNode?: ClassDeclaration;
  readonly mixins?: readonly ClassExpression[];
  readonly privateFields?: ReadonlyMap<string, PrivateField>;
  readonly withheld?: ReadonlySet<string>;
  readonly withheldFunctions?: ReadonlySet<string>;
  readonly readonlyFields?: ReadonlyMap<string, ReadonlyOwner>;
  readonly restrictedFields?: ReadonlyMap<string, RestrictedField>;
  readonly staticHolder?: string;
};

export type ReadonlyOwner = ClassLikeDeclaration | InterfaceDeclaration | TypeLiteralNode;

export interface RestrictedField {
  readonly access: KeywordAccess;
  readonly owner: ClassLikeDeclaration;
}

export interface PrivateField {
  readonly written: string;
  readonly owner: ClassLikeDeclaration;
}

export interface FieldInit {
  readonly name: string;
  readonly type: ShaderType;
  readonly init: Expression;
  readonly owner?: string;
  readonly typeArguments?: ReadonlyMap<string, ShaderType> | undefined;
}

export type FieldFunction = ArrowFunction | FunctionExpression;

export type ClassMethod = MethodDeclaration | FieldFunction;

export interface ClassMembers {
  readonly node: ClassDeclaration | ObjectLiteralExpression;
  readonly methods: readonly ClassMethod[];
  readonly accessors: readonly AccessorDeclaration[];
  readonly replaced?: readonly (ClassMethod | AccessorDeclaration)[];
  readonly ctor: ConstructorDeclaration | undefined;
  readonly fieldInits: readonly FieldInit[];
  readonly paramProps: readonly FieldInit[];
}
