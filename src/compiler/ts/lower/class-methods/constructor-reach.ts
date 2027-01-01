import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Node, SwitchStatement } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBreakOrContinueStatement,
  isCallExpression,
  isClassLikeDeclaration,
  isDefaultClause,
  isForStatement,
  isFunctionLike,
  isIdentifier,
  isIterationStatement,
  isNonNullExpression,
  isObjectBindingPattern,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isReturnStatement,
  isSwitchStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { reassignedAnywhere } from '../../abstract-const/reassigned-anywhere.js';
import { skipParenUp } from '../../abstract-const/syntax-lookup.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import { returnsThis } from '../../class-names/method-shape.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import { memberUses, type MemberUse } from './accessed-member.js';
import { assignedField, choiceOf } from './certain-assignment.js';
import { adding, holds, onEveryPath, UNREACHED, type CertainFields } from './certain-fields.js';
import type { MemberFunction } from './model.js';
import { SelfNames, type NamesObject } from './self-names.js';
import {
  calleesOf,
  memberAbove,
  memberFrom,
  overriddenBelow,
  startOf,
  type Callee,
  type ClassChain,
  type EffectiveMember,
} from './reach-lookup.js';
import { isAssertion } from '../../syntax/wrapper.js';

export type { ClassChain } from './reach-lookup.js';

export interface EarlyField {
  readonly at: Node;
  readonly field: string;
  readonly use: MemberUse;
  readonly by: EffectiveMember | undefined;
  readonly isAssigned: boolean;
}

export interface ConstructorReach {
  readonly members: readonly EffectiveMember[];
  readonly earlyFields: readonly EarlyField[];
  readonly assigned: ReadonlySet<string>;
}

interface Visit {
  readonly from: CertainFields;
  readonly adds: readonly string[];
}

interface Frame {
  readonly self: NamesObject;
  readonly depth: number;
  readonly by: EffectiveMember | undefined;
}

const isNameOnly = (n: Node): boolean =>
  isParameterDeclaration(n.parent) ||
  (isPropertyAccessExpression(n.parent) && n.parent.name === n) ||
  (isPropertyAssignment(n.parent) && n.parent.name === n) ||
  (isBindingElement(n.parent) && n.parent.propertyName === n);

const MOST_NESTED_BODIES = 64;
const MOST_VISITS_OF_A_BODY = 64;

export function constructorReach(
  chain: ClassChain,
  level: number,
  assignedAbove: ReadonlySet<string>,
  unset: ReadonlySet<string> = new Set(),
  from: readonly (Node | undefined)[] | undefined = undefined,
): ConstructorReach {
  const members = new Map<string, EffectiveMember>();
  const earlyFields = new Map<Node, EarlyField>();
  const known = new Set(declaredFieldsOf(chain[level]!).map((f) => f.name));
  const early = new Set(
    declaredFieldsOf(chain[0]!)
      .map((f) => f.name)
      .filter((f) => !known.has(f) || unset.has(f)),
  );
  const visited = new Map<Node, Map<string, Visit>>();
  const pending = new Map<Node, (() => void)[]>();
  const selves = new SelfNames(chain);
  let assigned: CertainFields = assignedAbove;
  let returned: CertainFields[] = [];
  let broken: CertainFields[] = [];
  let nested = 0;

  const afterOperandsOf = (n: Node, action: () => void): void => {
    const waiting = pending.get(n);
    if (waiting === undefined) action();
    else waiting.push(action);
  };
  const note = (found: EffectiveMember): void => {
    members.set(`${String(found.depth)} ${String(found.node.pos)}`, found);
  };
  const enter = (found: EffectiveMember, self: NamesObject): void => {
    note(found);
    selves.within(
      found.node.parameters.map((p) => [p, undefined]),
      () => walkBody(found.node.body, { self, depth: found.depth, by: found }, []),
    );
  };
  const enterEveryOverride = (): void => {
    const before = assigned;
    for (const m of overriddenBelow(chain, level)) {
      enter(m, 'always');
      assigned = before;
    }
  };
  const invoke = (
    call: CallExpression,
    callee: Callee | MemberFunction,
    to: Frame,
    from: Frame,
  ) => {
    const handed = call.arguments.map((a) => selves.naming(a, from.self));
    const isFollowed = handed.every((name, i) => {
      const p = callee.parameters[i];
      return (
        name === undefined ||
        (p !== undefined && isIdentifier(p.name) && p.dotDotDotToken === undefined)
      );
    });
    if (!isFollowed) enterEveryOverride();
    const visits = callee.body === undefined ? undefined : visited.get(callee.body);
    const isBeyond = nested >= MOST_NESTED_BODIES || (visits?.size ?? 0) >= MOST_VISITS_OF_A_BODY;
    const isHanded = handed.some((name) => name !== undefined);
    const scope = callee.parameters.map((p, i) => {
      if (isBeyond && isHanded) return [p, 'sometimes'] as const;
      const name = isFollowed ? handed[i] : undefined;
      return [p, name === 'always' && reassignedAnywhere(p) ? 'sometimes' : name] as const;
    });
    selves.within(scope, () =>
      walkBody(
        callee.body,
        to,
        scope.map(([, name]) => name),
      ),
    );
  };
  const access = (
    at: Expression,
    member: string,
    uses: readonly MemberUse[],
    find: (use: MemberUse) => EffectiveMember | undefined,
    receiver: NamesObject,
    frame: Frame,
  ): void => {
    const operation = skipParenUp(at).parent;
    for (const use of uses) {
      const found = find(use);
      if (found !== undefined && use === 'method' && isCallExpression(operation)) {
        note(found);
        const to = { self: receiver, depth: found.depth, by: found };
        afterOperandsOf(operation, () => invoke(operation, found.node, to, frame));
      } else if (found !== undefined && use === 'set') {
        afterOperandsOf(operation, () => enter(found, receiver));
      } else if (found !== undefined) enter(found, receiver);
      else if (early.has(emittedMemberName(member))) {
        earlyFields.set(at, {
          at,
          field: member,
          use: uses[0]!,
          by: frame.by,
          isAssigned: holds(assigned, member) && earlyFields.get(at)?.isAssigned !== false,
        });
      }
    }
  };
  const lookup =
    (member: string, depth: number) =>
    (use: MemberUse): EffectiveMember | undefined =>
      memberFrom(chain, startOf(member, depth), member, use);
  const isOwnMethodCall = (call: CallExpression, frame: Frame): boolean => {
    let callee = call.expression;
    while (isParenthesizedExpression(callee)) callee = callee.expression;
    if (!isPropertyAccessExpression(callee)) return false;
    const { expression, name } = callee;
    const isSuper = expression.kind === SyntaxKind.SuperKeyword;
    if (!isSuper && selves.naming(expression, frame.self) === undefined) return false;
    const found = isSuper
      ? memberAbove(chain, frame.depth, 'method', callee)
      : lookup(name.text, frame.depth)('method');
    return found !== undefined;
  };
  const handOver = (call: CallExpression, frame: Frame): void => {
    const callees = calleesOf(call);
    if (callees.length === 0) enterEveryOverride();
    const before = assigned;
    const after = callees.map((callee) => {
      assigned = before;
      const by = [...members.values()].find((m) => m.node === callee);
      invoke(call, callee, { self: undefined, depth: by?.depth ?? chain.length, by }, frame);
      return assigned;
    });
    if (after.length > 0) assigned = onEveryPath(after);
  };
  const followUse = (self: Expression, frame: Frame): void => {
    let at: Expression = self;
    while (
      isParenthesizedExpression(at.parent) ||
      isAssertion(at.parent) ||
      isNonNullExpression(at.parent)
    ) {
      at = at.parent;
    }
    const parent = at.parent;
    const { depth, by } = frame;
    const receiver = selves.naming(self, frame.self);
    if (isPropertyAccessExpression(parent) && parent.expression === at) {
      const { text } = parent.name;
      access(parent, text, memberUses(parent), lookup(text, depth), receiver, frame);
    } else if (isVariableDeclaration(parent) && isIdentifier(parent.name)) {
      return;
    } else if (isVariableDeclaration(parent) && isObjectBindingPattern(parent.name)) {
      for (const element of parent.name.elements) {
        const name = element.propertyName ?? element.name;
        if (name === undefined || !isIdentifier(name) || element.dotDotDotToken !== undefined) {
          enterEveryOverride();
        } else access(name, name.text, ['get'], lookup(name.text, depth), receiver, frame);
      }
    } else if (isReturnStatement(parent) || (isArrowFunction(parent) && parent.body === at)) {
      if (by === undefined || !returnsThis(by.node.body)) enterEveryOverride();
    } else if (isCallExpression(parent) && parent.arguments.includes(at)) {
      const first = parent.arguments.find((a) => selves.naming(a, frame.self) !== undefined);
      if (first === at && !isOwnMethodCall(parent, frame)) {
        afterOperandsOf(parent, () => handOver(parent, frame));
      }
    } else if (isCallExpression(at)) return;
    else enterEveryOverride();
  };

  const walkBody = (
    body: Node | undefined,
    frame: Frame,
    parameters: readonly NamesObject[],
  ): void => {
    if (body === undefined || assigned === UNREACHED) return;
    const key = [frame.depth, frame.self, ...parameters].join();
    const visits = visited.get(body) ?? new Map<string, Visit>();
    visited.set(body, visits);
    const last = visits.get(key);
    const atEntry = assigned;
    if (
      last !== undefined &&
      last.from !== UNREACHED &&
      [...last.from].every((f) => atEntry.has(f))
    ) {
      assigned = adding(assigned, last.adds);
      return;
    }
    const from = last === undefined ? atEntry : onEveryPath([atEntry, last.from]);
    visits.set(key, { from, adds: last?.adds ?? [] });
    nested++;
    const [outerReturned, outerBroken] = [returned, broken];
    returned = [];
    broken = [];
    selves.withAliasesOf(body, frame.self, () => walk(body, frame));
    const end = onEveryPath([assigned, ...returned]);
    const after = end === UNREACHED ? atEntry : end;
    assigned = after;
    [returned, broken] = [outerReturned, outerBroken];
    nested--;
    const inner = visits.get(key)!;
    const adds = [...after].filter((field) => !atEntry.has(field));
    visits.set(key, { from: inner.from, adds: [...new Set([...inner.adds, ...adds])] });
  };
  const walkAside = (n: Node, frame: Frame): void => {
    const first = isForStatement(n) ? n.initializer : undefined;
    if (first !== undefined) walk(first, frame);
    const [before, outerReturned, outerBroken] = [assigned, returned, broken];
    if (isFunctionLike(n)) returned = [];
    broken = [];
    n.forEachChild((child) => {
      if (child === first) return;
      walk(child, frame);
      assigned = before;
    });
    [returned, broken] = [isFunctionLike(n) ? outerReturned : returned, outerBroken];
  };
  const walkSwitch = (n: SwitchStatement, frame: Frame): void => {
    walk(n.expression, frame);
    const head = assigned;
    const outerBroken = broken;
    broken = [];
    let through: CertainFields = UNREACHED;
    for (const clause of n.caseBlock.clauses) {
      assigned = onEveryPath([head, through]);
      clause.forEachChild((child) => walk(child, frame));
      through = assigned;
    }
    const isTotal = n.caseBlock.clauses.some(isDefaultClause);
    assigned = onEveryPath([through, ...broken, ...(isTotal ? [] : [head])]);
    broken = outerBroken;
  };
  const walkParts = (n: Node, frame: Frame): void => {
    const choice = choiceOf(n);
    if (choice === undefined) {
      n.forEachChild((child) => walk(child, frame));
      return;
    }
    walk(choice.test, frame);
    const tested = assigned;
    const ends = choice.arms.map((arm) => {
      assigned = tested;
      walk(arm, frame);
      return assigned;
    });
    assigned = onEveryPath(choice.arms.length === 1 ? [...ends, tested] : ends);
  };
  const walk = (n: Node, frame: Frame): void => {
    if (assigned === UNREACHED || isClassLikeDeclaration(n)) return;
    const { self, depth } = frame;
    if (isPropertyAccessExpression(n) && n.expression.kind === SyntaxKind.SuperKeyword) {
      if (self !== undefined) {
        const above = (use: MemberUse): EffectiveMember | undefined =>
          memberAbove(chain, depth, use, n);
        access(n, n.name.text, memberUses(n), above, self, frame);
      }
      return;
    }
    if (
      (n.kind === SyntaxKind.ThisKeyword || isIdentifier(n)) &&
      !isNameOnly(n) &&
      selves.naming(n as Expression, self) !== undefined
    ) {
      followUse(n as Expression, frame);
    }
    if (isFunctionLike(n) || isIterationStatement(n, false)) {
      walkAside(
        n,
        isFunctionLike(n) && !isArrowFunction(n) ? { ...frame, self: undefined } : frame,
      );
      return;
    }
    if (isSwitchStatement(n)) {
      walkSwitch(n, frame);
      return;
    }
    const actions: (() => void)[] = [];
    const outer = pending.get(n);
    const waits = isCallExpression(n) || isBinaryExpression(n);
    if (waits) pending.set(n, actions);
    walkParts(n, frame);
    if (waits) {
      if (outer === undefined) pending.delete(n);
      else pending.set(n, outer);
      const settled = assigned;
      for (const action of actions) action();
      if (choiceOf(n) !== undefined) assigned = onEveryPath([settled, assigned]);
    }
    if (isCallExpression(n) && selves.naming(n, self) !== undefined) followUse(n, frame);
    if (isReturnStatement(n)) returned.push(assigned);
    if (isBreakOrContinueStatement(n) && n.kind === SyntaxKind.BreakStatement) {
      broken.push(assigned);
    }
    if (isReturnStatement(n) || isBreakOrContinueStatement(n)) assigned = UNREACHED;
    const field = assignedField(n, (e) => selves.naming(e, self) === 'always');
    if (field !== undefined) assigned = adding(assigned, [field]);
  };

  const cls = chain[level]!;
  const frame: Frame = { self: 'always', depth: level, by: undefined };
  const bodies = from ?? [
    ...(cls.members?.fieldInits ?? []).map((f) => f.init),
    cls.members?.ctor?.body,
  ];
  for (const body of bodies) walkBody(body, frame, []);
  const settled = onEveryPath([assigned]);
  return {
    members: [...members.values()],
    earlyFields: [...earlyFields.values()],
    assigned: settled === UNREACHED ? new Set() : settled,
  };
}
