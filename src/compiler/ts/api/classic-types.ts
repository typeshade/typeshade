import type {
  CanHaveModifiers,
  ClassElementBase,
  ExpressionWithTypeArguments,
  PropertyName,
  TypeElementBase,
  Declaration,
  DeclarationName,
  DoStatement,
  ForInStatement,
  ForOfStatement,
  ForStatement,
  MethodSignatureDeclaration,
  PropertySignatureDeclaration,
  SignatureDeclaration,
  StringLiteralLikeNode,
  WhileStatement,
} from 'typescript/ast';
import type { Checker } from 'typescript/sync';

export type TypeChecker = Checker;
export type StringLiteralLike = StringLiteralLikeNode;
export type PropertySignature = PropertySignatureDeclaration;
export type MethodSignature = MethodSignatureDeclaration;
export type HasModifiers = CanHaveModifiers;
export type SignatureDeclarationBase = SignatureDeclaration;
export type NamedDeclaration = Declaration & { readonly name?: DeclarationName };
export type IterationStatement =
  DoStatement | WhileStatement | ForStatement | ForInStatement | ForOfStatement;

export type ClassElement = ClassElementBase & { readonly name?: PropertyName };
export type TypeElement = TypeElementBase & { readonly name?: PropertyName };
export type HeritageClauseElement = ExpressionWithTypeArguments;
