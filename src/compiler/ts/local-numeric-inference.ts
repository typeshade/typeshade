// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  ClassElement,
  ClassLikeDeclaration,
  EntityName,
  Expression,
  FunctionDeclaration,
  Identifier,
  MethodDeclaration,
  NewExpression,
  Node,
  ParameterDeclaration,
  PropertyAccessExpression,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isModuleDeclaration,
  isNewExpression,
  isParameterDeclaration,
  isParameterPropertyDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isQualifiedName,
  isSetAccessorDeclaration,
  isTypeAssertion,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import type { ShaderType } from '../../core/ir/types.js';
import { i32T, u32T } from '../../core/ir/types.js';
import { isIntegerLiteralNode, isIntegerSelection } from './integer-literal-tree.js';
import { declarationOf, functionAround } from './lower/closures.js';
import { newTargetOf } from './lower/new-target.js';
import { scopedDeclaration } from './lower/new-target/scope.js';
import { namespaceMember } from './namespaces.js';
import { isStaticMember } from './class-names/member-modifiers.js';
import { writtenMemberName } from './class-names/member-names.js';
import { hasNoWrittenResult } from './abstract-const.js';
import { heritageTarget } from './syntax/heritage-target.js';
import { declaredNameOf } from './syntax/declared-name.js';
import { fileRunTable } from './source-file/run-state.js';

export interface LocalNumericInference {
  readonly type?: ShaderType;
  readonly conflict?: string;
}
const tables = fileRunTable<ReadonlyMap<VariableDeclaration, LocalNumericInference>>();

function stripParens(node: Expression): Expression {
  return isParenthesizedExpression(node) ? stripParens(node.expression) : node;
}
function candidate(decl: VariableDeclaration): boolean {
  if (
    (decl.type !== undefined && decl.type.kind !== SyntaxKind.NumberKeyword) ||
    decl.initializer === undefined ||
    !isIdentifier(decl.name)
  )
    return false;
  if (
    !(isIntegerLiteralNode(decl.initializer) || isIntegerSelection(decl.initializer)) ||
    functionAround(decl) === undefined
  )
    return false;
  const list = decl.parent;
  return (
    isVariableDeclarationList(list) &&
    isVariableStatement(list.parent) &&
    (list.flags & (NodeFlags.Let | NodeFlags.Const)) !== 0
  );
}
function declaredParameter(call: CallExpression, index: number): string | undefined {
  const callee = stripParens(call.expression);
  if (!isIdentifier(callee)) return undefined;
  const decl = declarationOf(callee);
  if (
    decl === undefined ||
    !isFunctionDeclaration(decl) ||
    decl.body === undefined ||
    (decl.typeParameters?.length ?? 0) !== 0
  )
    return undefined;
  return scalarAnnotation(decl.parameters[index]?.type);
}
function scalarAnnotation(type: TypeNode | undefined): string | undefined {
  if (
    type === undefined ||
    !isTypeReferenceNode(type) ||
    !isIdentifier(type.typeName) ||
    (type.typeArguments?.length ?? 0) !== 0
  )
    return undefined;
  const name = type.typeName.text;
  return name === 'i32' || name === 'u32' || name === 'f32' || name === 'f64' ? name : undefined;
}

class DeclaredContexts {
  constructor(private readonly sourceFile: SourceFile) {}

  private named(node: Expression | EntityName): Node | undefined {
    if (isIdentifier(node)) return scopedDeclaration(node);
    if (isParenthesizedExpression(node)) return this.named(node.expression);
    if (isPropertyAccessExpression(node) || isQualifiedName(node)) {
      const parent = this.named(isQualifiedName(node) ? node.left : node.expression);
      const name = isQualifiedName(node) ? node.right : node.name;
      return parent !== undefined && isModuleDeclaration(parent)
        ? namespaceMember(parent, name.text)
        : undefined;
    }
    return undefined;
  }

  private fromType(type: TypeNode | undefined): ClassLikeDeclaration | undefined {
    if (type === undefined || !isTypeReferenceNode(type)) return undefined;
    const decl = this.named(type.typeName);
    return decl !== undefined && isClassLikeDeclaration(decl) ? decl : undefined;
  }

  private enclosing(node: Node): { cls: ClassLikeDeclaration; static: boolean } | undefined {
    for (let at = node.parent; at !== undefined; at = at.parent) {
      if (isArrowFunction(at)) continue;
      if (isFunctionLike(at)) {
        return isClassLikeDeclaration(at.parent)
          ? { cls: at.parent, static: isStaticMember(at) }
          : undefined;
      }
      if (isPropertyDeclaration(at) && isClassLikeDeclaration(at.parent)) {
        return { cls: at.parent, static: isStaticMember(at) };
      }
    }
    return undefined;
  }

  private base(cls: ClassLikeDeclaration): ClassLikeDeclaration | undefined {
    const first = cls.heritageClauses?.find((clause) => clause.token === SyntaxKind.ExtendsKeyword)
      ?.types[0];
    const decl = first === undefined ? undefined : this.named(heritageTarget(first));
    return decl !== undefined && isClassLikeDeclaration(decl) ? decl : undefined;
  }

  private member(
    cls: ClassLikeDeclaration,
    name: string,
    isStatic: boolean,
  ): ClassElement | ParameterDeclaration | undefined {
    const seen = new Set<ClassLikeDeclaration>();
    for (let at: ClassLikeDeclaration | undefined = cls; at !== undefined; at = this.base(at)) {
      if (seen.has(at)) return undefined;
      seen.add(at);
      const own = at.members.find((member) => {
        const written = declaredNameOf(member);
        return (
          written !== undefined &&
          writtenMemberName(written) === name &&
          isStaticMember(member) === isStatic
        );
      });
      if (own !== undefined) return own;
      if (!isStatic) {
        const ctor = at.members.find(isConstructorDeclaration);
        const field = ctor?.parameters.find(
          (parameter) =>
            isIdentifier(parameter.name) &&
            parameter.name.text === name &&
            isParameterPropertyDeclaration(parameter, ctor!),
        );
        if (field !== undefined) return field;
      }
    }
    return undefined;
  }

  private receiver(
    expression: Expression,
    seen: Set<Node>,
  ): { cls: ClassLikeDeclaration; static: boolean } | undefined {
    const node = stripParens(expression);
    if (node.kind === SyntaxKind.ThisKeyword || node.kind === SyntaxKind.SuperKeyword) {
      const owner = this.enclosing(node);
      if (owner === undefined) return undefined;
      const cls = node.kind === SyntaxKind.SuperKeyword ? this.base(owner.cls) : owner.cls;
      return cls === undefined ? undefined : { cls, static: owner.static };
    }
    const named = this.named(node);
    if (named !== undefined && isClassLikeDeclaration(named)) return { cls: named, static: true };
    if (isNewExpression(node)) {
      const target = newTargetOf(node, this.sourceFile);
      return target.kind === 'class' ? { cls: target.decl, static: false } : undefined;
    }
    const cls = this.fromType(this.expressionType(node, seen));
    if (cls !== undefined) return { cls, static: false };
    if (isIdentifier(node)) {
      const decl = declarationOf(node);
      if (
        decl !== undefined &&
        isVariableDeclaration(decl) &&
        decl.type === undefined &&
        decl.initializer !== undefined &&
        !seen.has(decl)
      ) {
        seen.add(decl);
        const owner = this.receiver(decl.initializer, seen);
        seen.delete(decl);
        return owner;
      }
    }
    return undefined;
  }

  private accessed(
    node: PropertyAccessExpression,
    seen: Set<Node>,
  ): ClassElement | ParameterDeclaration | undefined {
    const owner = this.receiver(node.expression, seen);
    return owner === undefined ? undefined : this.member(owner.cls, node.name.text, owner.static);
  }

  private expressionType(expression: Expression, seen: Set<Node>): TypeNode | undefined {
    const node = stripParens(expression);
    if (seen.has(node)) return undefined;
    seen.add(node);
    let type: TypeNode | undefined;
    if (isIdentifier(node)) {
      const decl = declarationOf(node);
      if (decl !== undefined && (isVariableDeclaration(decl) || isParameterDeclaration(decl))) {
        type = decl.type;
        if (
          type === undefined &&
          isVariableDeclaration(decl) &&
          decl.initializer !== undefined &&
          !seen.has(decl)
        ) {
          seen.add(decl);
          type = this.expressionType(decl.initializer, seen);
          seen.delete(decl);
        }
      }
    } else if (isPropertyAccessExpression(node)) {
      const member = this.accessed(node, seen);
      if (
        member !== undefined &&
        (isPropertyDeclaration(member) ||
          isGetAccessorDeclaration(member) ||
          isParameterDeclaration(member))
      ) {
        type =
          isGetAccessorDeclaration(member) && hasNoWrittenResult(member, this.sourceFile)
            ? undefined
            : member.type;
      } else if (member !== undefined && isSetAccessorDeclaration(member)) {
        type = member.parameters[0]?.type;
      }
    } else if (isCallExpression(node)) {
      const callable = this.callable(node, seen);
      type =
        callable === undefined || hasNoWrittenResult(callable, this.sourceFile)
          ? undefined
          : callable.type;
    } else if (isAsExpression(node) || isTypeAssertion(node)) {
      type = node.type;
    }
    seen.delete(node);
    return type;
  }

  private callable(
    node: CallExpression,
    seen: Set<Node>,
  ): FunctionDeclaration | MethodDeclaration | undefined {
    const callee = stripParens(node.expression);
    const decl = isIdentifier(callee)
      ? declarationOf(callee)
      : isPropertyAccessExpression(callee)
        ? this.accessed(callee, seen)
        : undefined;
    return decl !== undefined &&
      (isFunctionDeclaration(decl) || isMethodDeclaration(decl)) &&
      decl.body !== undefined
      ? decl
      : undefined;
  }

  parameter(node: CallExpression | NewExpression, index: number): string | undefined {
    if (isCallExpression(node)) {
      if (isIdentifier(stripParens(node.expression))) return declaredParameter(node, index);
      return scalarAnnotation(this.callable(node, new Set())?.parameters[index]?.type);
    }
    const target = newTargetOf(node, this.sourceFile);
    if (target.kind !== 'class') return undefined;
    const seen = new Set<ClassLikeDeclaration>();
    for (
      let at: ClassLikeDeclaration | undefined = target.decl;
      at !== undefined;
      at = this.base(at)
    ) {
      if (seen.has(at)) return undefined;
      seen.add(at);
      const ctor = at.members.find(isConstructorDeclaration);
      if (ctor !== undefined)
        return ctor.body === undefined ? undefined : scalarAnnotation(ctor.parameters[index]?.type);
    }
    return undefined;
  }

  scalar(expression: Expression): string | undefined {
    return scalarAnnotation(this.expressionType(expression, new Set()));
  }
}
function analyze(sourceFile: SourceFile): ReadonlyMap<VariableDeclaration, LocalNumericInference> {
  const demands = new Map<VariableDeclaration, Set<string>>();
  const contexts = new DeclaredContexts(sourceFile);
  const demand = (expression: Expression, type: string | undefined): void => {
    if (type === undefined) return;
    const argument = stripParens(expression);
    if (!isIdentifier(argument)) return;
    const decl = declarationOf(argument);
    if (decl === undefined || !isVariableDeclaration(decl) || !candidate(decl)) return;
    let types = demands.get(decl);
    if (types === undefined) demands.set(decl, (types = new Set()));
    types.add(type);
  };
  const visit = (node: Node): void => {
    if (isCallExpression(node) || isNewExpression(node)) {
      for (const [index, arg] of (node.arguments ?? []).entries()) {
        demand(arg, contexts.parameter(node, index));
      }
    } else if (isVariableDeclaration(node) && node.initializer !== undefined) {
      demand(node.initializer, scalarAnnotation(node.type));
    } else if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken) {
      demand(node.right, contexts.scalar(node.left));
      demand(node.left, contexts.scalar(node.right));
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  const result = new Map<VariableDeclaration, LocalNumericInference>();
  for (const [decl, types] of demands) {
    const kinds = [...types].sort();
    if (types.size > 1) {
      const name = (decl.name as Identifier).text;
      result.set(decl, {
        conflict: `Cannot infer "${name}": its declared uses require ${kinds.join(' and ')}. Write an explicit type annotation on "${name}" and cast the arguments that need another type.`,
      });
    } else if (types.has('i32')) result.set(decl, { type: i32T });
    else if (types.has('u32')) result.set(decl, { type: u32T });
  }
  return result;
}
export function localNumericInference(
  decl: VariableDeclaration,
  sourceFile: SourceFile,
): LocalNumericInference | undefined {
  if (!candidate(decl)) return undefined;
  let table = tables.get(sourceFile);
  if (table === undefined) tables.set(sourceFile, (table = analyze(sourceFile)));
  return table.get(decl);
}
