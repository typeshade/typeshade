import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  ClassElement,
  ClassLikeDeclaration,
  EntityName,
  Expression,
  Node,
  ParameterDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isAccessorDeclaration,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isConstructorDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isMethodDeclaration,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import { writtenMemberName } from './class-names/member-names.js';
import {
  isStaticMember,
  isReadonlyMember,
  type KeywordAccess,
} from './class-names/member-modifiers.js';
import { enclosingClasses } from './class-names/private-owner.js';
import { staticThisClass } from './class-names/static-this.js';
import { heritageTarget } from './syntax/heritage-target.js';
import { declaredNameOf } from './syntax/declared-name.js';
import { mixinClassOf } from './mixins.js';
import { fileRunTable } from './source-file/run-state.js';

function namesSuper(node: Node, member: string): boolean {
  if (
    isPropertyAccessExpression(node) &&
    node.expression.kind === SyntaxKind.SuperKeyword &&
    node.name.text === member
  ) {
    return true;
  }
  return node.forEachChild((n) => namesSuper(n, member)) ?? false;
}

const WRITTEN_STATICS = fileRunTable<ReadonlySet<string>>();

export function writtenStaticFields(sourceFile: SourceFile): ReadonlySet<string> {
  const cached = WRITTEN_STATICS.get(sourceFile);
  if (cached !== undefined) return cached;
  const fields = new Map<string, Set<string>>();
  const classes: ClassDeclaration[] = [];
  const collect = (n: Node): void => {
    if (isClassDeclaration(n) && n.name !== undefined) {
      classes.push(n);
      const own = fields.get(n.name.text) ?? new Set<string>();
      for (const m of n.members) {
        if (!isPropertyDeclaration(m) || !isStaticMember(m) || isReadonlyMember(m)) continue;
        const written = writtenMemberName(m.name);
        if (written !== undefined) own.add(written);
      }
      fields.set(n.name.text, own);
    }
    n.forEachChild(collect);
  };
  collect(sourceFile);
  const byName = classesByName(sourceFile);
  const baseOf = (cls: ClassDeclaration): ClassDeclaration | undefined => {
    const first = cls.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types[0];
    const e = first === undefined ? undefined : heritageTarget(first);
    const found = e !== undefined && isIdentifier(e) ? byName.get(e.text) : undefined;
    return found?.length === 1 ? found[0] : undefined;
  };
  const declaresStatic = (cls: ClassDeclaration, member: string): boolean =>
    cls.members.some(
      (m) =>
        (isMethodDeclaration(m) || isAccessorDeclaration(m)) &&
        isStaticMember(m) &&
        writtenMemberName(m.name) === member,
    );
  const reachesSuper = (cls: ClassDeclaration, member: string): boolean =>
    cls.members.some((m) => isStaticMember(m) && namesSuper(m, member));
  const runsFor = (owner: ClassDeclaration, member: string | undefined): string[] => {
    const out = [owner.name!.text];
    if (member === undefined) return out;
    for (const cls of classes) {
      for (let at: ClassDeclaration | undefined = cls, depth = 0; at !== undefined; depth++) {
        if (at === owner) {
          if (cls !== owner) out.push(cls.name!.text);
          break;
        }
        if (depth > classes.length) break;
        if (declaresStatic(at, member) && !reachesSuper(at, member)) break;
        at = baseOf(at);
      }
    }
    return out;
  };
  const declaringAncestor = (name: string, field: string): string | undefined => {
    const found = byName.get(name);
    let at = found?.length === 1 ? baseOf(found[0]!) : undefined;
    for (let depth = 0; at !== undefined && depth <= classes.length; depth++) {
      if (fields.get(at.name!.text)?.has(field)) return at.name!.text;
      at = baseOf(at);
    }
    return undefined;
  };
  const out = new Set<string>();
  const rootsOf = (target: Expression): string[] => {
    let at = target;
    for (;;) {
      while (isParenthesizedExpression(at)) at = at.expression;
      if (isPropertyAccessExpression(at)) {
        let obj: Expression = at.expression;
        while (isParenthesizedExpression(obj)) obj = obj.expression;
        const field = at.name.text;
        const owners = isIdentifier(obj)
          ? [obj.text]
          : obj.kind === SyntaxKind.ThisKeyword
            ? thisClassesOf(obj)
            : [];
        const keys = owners.filter((c) => fields.get(c)?.has(field)).map((c) => `${c}.${field}`);
        if (keys.length > 0) return keys;
        if (at !== target) {
          const above = owners
            .map((c) => declaringAncestor(c, field))
            .filter((c): c is string => c !== undefined);
          if (above.length > 0) return above.map((c) => `${c}.${field}`);
        }
        at = at.expression;
        continue;
      }
      if (isElementAccessExpression(at)) {
        at = at.expression;
        continue;
      }
      return [];
    }
  };
  const thisClassesOf = (node: Node): string[] => {
    const owner = staticThisClass(node);
    if (owner?.name === undefined) return [];
    let member: Node = node;
    while (member.parent !== owner) member = member.parent;
    return runsFor(
      owner,
      isMethodDeclaration(member) || isAccessorDeclaration(member)
        ? writtenMemberName(member.name)
        : undefined,
    );
  };
  const visit = (n: Node): void => {
    let target: Expression | undefined;
    if (
      isBinaryExpression(n) &&
      n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= SyntaxKind.LastAssignment
    ) {
      target = n.left;
    } else if (
      (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
      (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
    ) {
      target = n.operand;
    }
    if (target !== undefined) for (const key of rootsOf(target)) out.add(key);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  WRITTEN_STATICS.set(sourceFile, out);
  return out;
}

const CLASSES = fileRunTable<ReadonlyMap<string, ClassDeclaration[]>>();

function classesByName(sourceFile: SourceFile): ReadonlyMap<string, ClassDeclaration[]> {
  const cached = CLASSES.get(sourceFile);
  if (cached !== undefined) return cached;
  const out = new Map<string, ClassDeclaration[]>();
  const walk = (n: Node): void => {
    if (isClassDeclaration(n) && n.name !== undefined) {
      const list = out.get(n.name.text) ?? [];
      list.push(n);
      out.set(n.name.text, list);
    }
    n.forEachChild(walk);
  };
  walk(sourceFile);
  CLASSES.set(sourceFile, out);
  return out;
}

export function memberDeclarationInChain(
  cls: ClassLikeDeclaration,
  member: string,
  isStatic: boolean,
): ClassElement | ParameterDeclaration | undefined {
  const seen = new Set<ClassLikeDeclaration>();
  let at: ClassLikeDeclaration | undefined = cls;
  while (at !== undefined && !seen.has(at)) {
    seen.add(at);
    for (const m of at.members) {
      if (isConstructorDeclaration(m)) {
        if (isStatic) continue;
        for (const p of m.parameters) {
          if (isIdentifier(p.name) && p.name.text === member && p.getModifiers()?.length) {
            return p;
          }
        }
        continue;
      }
      const name = declaredNameOf(m);
      if (name === undefined || isStaticMember(m) !== isStatic) continue;
      if (writtenMemberName(name) === member) return m;
    }
    at = baseClassOf(at);
  }
  return undefined;
}

export function baseClassOf(cls: ClassLikeDeclaration): ClassDeclaration | undefined {
  const first = cls.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types[0];
  const e = first === undefined ? undefined : heritageTarget(first);
  const found: readonly ClassDeclaration[] | undefined =
    e !== undefined && isIdentifier(e) ? classesByName(cls.getSourceFile()).get(e.text) : undefined;
  return found?.length === 1 ? found[0] : undefined;
}

export function classExtends(
  cls: ClassLikeDeclaration,
  owner: ClassLikeDeclaration,
): boolean | 'unknown' {
  const byName = classesByName(cls.getSourceFile());
  const seen = new Set<ClassLikeDeclaration>();
  const viaExpr = (e: Expression | EntityName): boolean | 'unknown' => {
    if (isIdentifier(e)) {
      const found = byName.get(e.text);
      if (found === undefined) return 'unknown';
      let unknown = false;
      for (const c of found) {
        const r = via(c);
        if (r === true) return true;
        if (r === 'unknown') unknown = true;
      }
      return unknown ? 'unknown' : false;
    }
    if (isCallExpression(e)) {
      if (mixinClassOf(e) === owner) return true;
      let unknown = false;
      for (const a of e.arguments) {
        const r = viaExpr(a);
        if (r === true) return true;
        if (r === 'unknown') unknown = true;
      }
      return unknown ? 'unknown' : false;
    }
    return 'unknown';
  };
  const via = (c: ClassLikeDeclaration): boolean | 'unknown' => {
    if (c === owner) return true;
    if (seen.has(c)) return false;
    seen.add(c);
    let unknown = false;
    for (const h of c.heritageClauses ?? []) {
      if (h.token !== SyntaxKind.ExtendsKeyword) continue;
      for (const t of h.types) {
        const r = viaExpr(heritageTarget(t));
        if (r === true) return true;
        if (r === 'unknown') unknown = true;
      }
    }
    return unknown ? 'unknown' : false;
  };
  let unknown = false;
  for (const h of cls.heritageClauses ?? []) {
    if (h.token !== SyntaxKind.ExtendsKeyword) continue;
    for (const t of h.types) {
      const r = viaExpr(heritageTarget(t));
      if (r === true) return true;
      if (r === 'unknown') unknown = true;
    }
  }
  return unknown ? 'unknown' : false;
}

export function keywordAccessVia(
  access: KeywordAccess,
  owner: ClassLikeDeclaration,
  at: Node,
): ClassLikeDeclaration | 'granted' | undefined {
  const around = enclosingClasses(at);
  if (around.includes(owner)) return owner;
  if (access === 'private') return undefined;
  let granted = false;
  for (const cls of around) {
    const r = classExtends(cls, owner);
    if (r === true) return cls;
    if (r === 'unknown') granted = true;
  }
  return granted ? 'granted' : undefined;
}
