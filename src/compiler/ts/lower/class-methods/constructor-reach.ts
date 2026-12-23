import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  CallExpression,
  Expression,
  FunctionDeclaration,
  Identifier,
  Node,
} from 'typescript/ast';
import {
  isArrowFunction,
  isAsExpression,
  isCallExpression,
  isClassLikeDeclaration,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isNonNullExpression,
  isObjectBindingPattern,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import {
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { returnsThis } from '../../class-names/method-shape.js';
import type { CollectedStruct } from '../../struct-model.js';
import { memberNameOf } from '../../structs/field-function.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import { declarationOf } from '../closures.js';
import { memberUses, type MemberUse } from './accessed-member.js';
import { accessorHalf, memberFunctionsOf } from './member-lookup.js';
import type { MemberFunction } from './model.js';

export interface EffectiveMember {
  readonly node: MemberFunction;
  readonly member: string;
  readonly depth: number;
}

export interface EarlyField {
  readonly at: Node;
  readonly field: string;
  readonly use: MemberUse;
  readonly by: EffectiveMember | undefined;
}

export interface ConstructorReach {
  readonly members: readonly EffectiveMember[];
  readonly earlyFields: readonly EarlyField[];
}

export type ClassChain = readonly CollectedStruct[];

const startOf = (member: string, depth: number): number => (isPrivateName(member) ? depth : 0);

const useOf = (m: MemberFunction): MemberUse => accessorHalf(m) ?? 'method';

function memberFrom(
  chain: ClassChain,
  from: number,
  member: string,
  use: MemberUse,
): EffectiveMember | undefined {
  for (let depth = from; depth < chain.length; depth++) {
    const sameKind = memberFunctionsOf(chain[depth]!).filter(
      (m) =>
        !isStaticMember(m) &&
        writtenMemberName(memberNameOf(m)) === member &&
        (useOf(m) === 'method') === (use === 'method'),
    );
    if (sameKind.length === 0) continue;
    const node = sameKind.find((m) => useOf(m) === use);
    return node === undefined ? undefined : { node, member, depth };
  }
  return undefined;
}

function overriddenBelow(chain: ClassChain, level: number): EffectiveMember[] {
  const out = new Map<string, EffectiveMember>();
  for (const base of chain.slice(level)) {
    for (const m of memberFunctionsOf(base)) {
      const written = isStaticMember(m) ? undefined : writtenMemberName(memberNameOf(m));
      if (written === undefined) continue;
      const found = memberFrom(chain, 0, written, useOf(m));
      if (found !== undefined && found.depth < level) out.set(`${useOf(m)} ${written}`, found);
    }
  }
  return [...out.values()];
}

function functionNamed(callee: Identifier): FunctionDeclaration | ArrowFunction | undefined {
  const decl = declarationOf(callee);
  if (decl === undefined) return undefined;
  if (isFunctionDeclaration(decl)) return decl;
  return isVariableDeclaration(decl) &&
    decl.initializer !== undefined &&
    isArrowFunction(decl.initializer)
    ? decl.initializer
    : undefined;
}

export function constructorReach(chain: ClassChain, level: number): ConstructorReach {
  const members = new Map<MemberFunction, EffectiveMember>();
  const earlyFields = new Map<Node, EarlyField>();
  const known = new Set(declaredFieldsOf(chain[level]!).map((f) => f.name));
  const early = new Set(
    declaredFieldsOf(chain[0]!)
      .map((f) => f.name)
      .filter((f) => !known.has(f)),
  );
  const visited = new Set<Node>();
  const selves = new Set<Node>();

  const enter = (found: EffectiveMember): void => {
    members.set(found.node, found);
    walkOnce(found.node.body, found.depth, found);
  };
  const enterEveryOverride = (): void => {
    for (const m of overriddenBelow(chain, level)) enter(m);
  };
  const isSelf = (input: Expression, bindsThis: boolean): boolean => {
    if (isParenthesizedExpression(input) || isAsExpression(input) || isNonNullExpression(input)) {
      return isSelf(input.expression, bindsThis);
    }
    if (input.kind === SyntaxKind.ThisKeyword) return bindsThis;
    if (isIdentifier(input)) {
      const decl = declarationOf(input);
      return decl !== undefined && selves.has(decl);
    }
    if (isCallExpression(input) && isPropertyAccessExpression(input.expression)) {
      const { expression, name } = input.expression;
      if (!isSelf(expression, bindsThis)) return false;
      const method = memberFrom(chain, 0, name.text, 'method');
      return method !== undefined && returnsThis(method.node.body);
    }
    return false;
  };
  const access = (
    at: Node,
    member: string,
    uses: readonly MemberUse[],
    from: number,
    by: EffectiveMember | undefined,
  ): void => {
    for (const use of uses) {
      const found = memberFrom(chain, from, member, use);
      if (found !== undefined) enter(found);
      else if (early.has(emittedMemberName(member))) {
        earlyFields.set(at, { at, field: member, use: uses[0]!, by });
      }
    }
  };
  const handOver = (call: CallExpression, self: Expression): void => {
    const callee = isIdentifier(call.expression) ? functionNamed(call.expression) : undefined;
    const param = callee?.parameters[call.arguments.indexOf(self)];
    if (
      callee?.body === undefined ||
      param === undefined ||
      !isIdentifier(param.name) ||
      param.dotDotDotToken !== undefined
    ) {
      enterEveryOverride();
      return;
    }
    if (!selves.has(param)) visited.delete(callee.body);
    selves.add(param);
    walkOnce(callee.body, chain.length, undefined, false);
  };
  const use = (self: Expression, depth: number, by: EffectiveMember | undefined): void => {
    let at: Expression = self;
    while (
      isParenthesizedExpression(at.parent) ||
      isAsExpression(at.parent) ||
      isNonNullExpression(at.parent)
    ) {
      at = at.parent;
    }
    const parent = at.parent;
    if (isPropertyAccessExpression(parent) && parent.expression === at) {
      access(parent, parent.name.text, memberUses(parent), startOf(parent.name.text, depth), by);
    } else if (isVariableDeclaration(parent) && isIdentifier(parent.name)) {
      return;
    } else if (isVariableDeclaration(parent) && isObjectBindingPattern(parent.name)) {
      for (const element of parent.name.elements) {
        const name = element.propertyName ?? element.name;
        if (name === undefined || !isIdentifier(name) || element.dotDotDotToken !== undefined) {
          enterEveryOverride();
        } else access(element, name.text, ['get'], startOf(name.text, depth), by);
      }
    } else if (isReturnStatement(parent) || (isArrowFunction(parent) && parent.body === at)) {
      if (by === undefined || !returnsThis(by.node.body)) enterEveryOverride();
    } else if (isCallExpression(parent) && parent.arguments.includes(at)) handOver(parent, at);
    else if (isCallExpression(at)) return;
    else enterEveryOverride();
  };
  const aliasesIn = (body: Node, bindsThis: boolean): void => {
    let grew = false;
    const walk = (n: Node): void => {
      if (
        isVariableDeclaration(n) &&
        isIdentifier(n.name) &&
        n.initializer !== undefined &&
        !selves.has(n) &&
        isSelf(n.initializer, bindsThis)
      ) {
        selves.add(n);
        grew = true;
      }
      n.forEachChild(walk);
    };
    do {
      grew = false;
      walk(body);
    } while (grew);
  };
  const walkOnce = (
    body: Node | undefined,
    depth: number,
    by: EffectiveMember | undefined,
    bindsThis = true,
  ): void => {
    if (body === undefined || visited.has(body)) return;
    visited.add(body);
    aliasesIn(body, bindsThis);
    const walk = (n: Node, binds: boolean): void => {
      if (isClassLikeDeclaration(n)) return;
      if (
        isPropertyAccessExpression(n) &&
        n.expression.kind === SyntaxKind.SuperKeyword &&
        depth + 1 < chain.length
      ) {
        access(n, n.name.text, memberUses(n), depth + 1, by);
      } else if (
        (n.kind === SyntaxKind.ThisKeyword || isIdentifier(n) || isCallExpression(n)) &&
        !(isIdentifier(n) && isParameterDeclaration(n.parent)) &&
        isSelf(n as Expression, binds)
      ) {
        use(n as Expression, depth, by);
      }
      const inner = binds && !(isFunctionLike(n) && !isArrowFunction(n));
      n.forEachChild((child) => walk(child, inner));
    };
    walk(body, bindsThis);
  };

  const cls = chain[level]!;
  walkOnce(cls.members?.ctor?.body, level, undefined);
  for (const f of cls.members?.fieldInits ?? []) walkOnce(f.init, level, undefined);
  return { members: [...members.values()], earlyFields: [...earlyFields.values()] };
}
