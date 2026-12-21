import { ModifierFlags, SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  ClassElement,
  ClassLikeDeclaration,
  Declaration,
  FunctionLikeDeclaration,
  Node,
  ParameterDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isAccessorDeclaration,
  isClassDeclaration,
  isClassElement,
  isClassExpression,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isParameterDeclaration,
  isParameterPropertyDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { baseClassOf, memberDeclarationInChain } from '../class-names.js';
import {
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../class-names/member-names.js';
import { holdsFunction } from '../class-names/method-shape.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { qualifiedParts } from '../namespaces.js';
import type { CollectedStruct } from '../struct-model.js';
import { classDiag } from './diagnostics.js';
import { a, writtenOwner, twoBodies, twoHalves } from './class-wording.js';
import { declaredNameOf } from '../syntax/declared-name.js';

type OverrideKind = 'field' | 'field that holds a function' | 'method' | 'accessor';

function overrideKindOf(d: ClassElement | ParameterDeclaration): OverrideKind | undefined {
  if (isParameterDeclaration(d)) return 'field';
  if (isPropertyDeclaration(d)) return holdsFunction(d) ? 'field that holds a function' : 'field';
  if (isMethodDeclaration(d)) return 'method';
  if (isGetAccessorDeclaration(d) || isSetAccessorDeclaration(d)) return 'accessor';
  return undefined;
}

// Why: TypeScript refuses TS2423, TS2425 and TS2426 between a method and a property or an
// accessor, TS2610 and TS2611 between a property and an accessor, and TS2416 between a field of a
// shader type and a function.
function mayOverride(mine: OverrideKind, theirs: OverrideKind, abstract: boolean): boolean {
  if (mine === theirs) return true;
  if (mine === 'field that holds a function' && theirs === 'method') return true;
  return abstract && mine === 'field' && theirs === 'accessor';
}

export function checkOverrideKinds(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const ownerOf = (d: ClassElement | ParameterDeclaration): string => {
    const cls = isParameterDeclaration(d) ? d.parent.parent : d.parent;
    return isClassLikeDeclaration(cls) && cls.name !== undefined ? cls.name.text : '';
  };
  const visit = (node: Node): void => {
    node.forEachChild(visit);
    if (!isClassDeclaration(node) || node.name === undefined) return;
    const base = baseClassOf(node);
    if (base === undefined) return;
    const cls = node.name.text;
    const said = new Set<string>();
    const check = (name: string, mine: OverrideKind, at: Node): void => {
      if (said.has(name) || isPrivateName(name)) return;
      const prior = memberDeclarationInChain(base, name, false);
      const theirs = prior === undefined ? undefined : overrideKindOf(prior);
      if (prior === undefined || theirs === undefined) return;
      const abstract =
        (getCombinedModifierFlags(prior as Declaration) & ModifierFlags.Abstract) !== 0;
      if (mayOverride(mine, theirs, abstract)) return;
      said.add(name);
      const owner = ownerOf(prior);
      const type = isPropertyDeclaration(prior) ? prior.type?.getText(sourceFile) : undefined;
      diagnostics.push(
        classDiag(
          sourceFile,
          at,
          abstract && mine === 'accessor' && theirs === 'field'
            ? `"${cls}.${name}" is an accessor, and the "${owner}.${name}" it overrides is an ` +
                `abstract field, which every struct below "${owner}" holds as a member, so a ` +
                `read of it would never reach the accessor. Declare it in "${owner}" as ` +
                `"abstract get ${name}(): ${type ?? 'T'}".`
            : `"${cls}.${name}" is ${a(mine)}, and the "${owner}.${name}" it overrides is ` +
                `${a(theirs)}; TypeScript refuses an override of another kind. Declare it as ` +
                `${a(theirs)}, or rename it.`,
        ),
      );
    };
    for (const m of node.members) {
      if (isConstructorDeclaration(m)) {
        for (const p of m.parameters) {
          if (isIdentifier(p.name) && isParameterPropertyDeclaration(p, m)) {
            check(p.name.text, 'field', p.name);
          }
        }
        continue;
      }
      const written = declaredNameOf(m);
      if (written === undefined || isStaticMember(m)) continue;
      const name = writtenMemberName(written);
      const mine = overrideKindOf(m);
      if (name !== undefined && mine !== undefined) check(name, mine, written);
    }
    const walk = (n: Node): void => {
      if (isClassLikeDeclaration(n) || isFunctionDeclaration(n) || isFunctionExpression(n)) return;
      if (isPropertyAccessExpression(n) && n.expression.kind === SyntaxKind.SuperKeyword) {
        const name = n.name.text;
        const prior = memberDeclarationInChain(base, name, false);
        if (prior !== undefined && isPropertyDeclaration(prior) && holdsFunction(prior)) {
          diagnostics.push(
            classDiag(
              sourceFile,
              n,
              `"super.${name}" names a field that holds a function, and a field is the object's ` +
                `own, which "super" does not reach. Declare "${ownerOf(prior)}.${name}" as a ` +
                `method, or write "this.${name}".`,
            ),
          );
        }
      }
      n.forEachChild(walk);
    };
    for (const m of node.members) if (!isStaticMember(m)) m.forEachChild(walk);
  };
  visit(sourceFile);
}

function wholeClassName(cls: ClassLikeDeclaration): string {
  return isClassDeclaration(cls) ? qualifiedParts(cls).join('.') : writtenOwner(cls);
}

const isAbstractNode = (n: Node): boolean =>
  (getCombinedModifierFlags(n as Declaration) & ModifierFlags.Abstract) !== 0;

const bodiesOf = (cls: ClassLikeDeclaration, member: ClassElement, name: string): ClassElement[] =>
  cls.members.filter((m) => {
    const written = declaredNameOf(m);
    return (
      m.kind === member.kind &&
      (m as FunctionLikeDeclaration).body !== undefined &&
      written !== undefined &&
      writtenMemberName(written) === name &&
      isStaticMember(m) === isStaticMember(member)
    );
  });

export function abstractRefusal(
  member: ClassElement,
  name: string,
): { message: string; withhold: boolean } | undefined {
  if (!isAbstractNode(member)) return undefined;
  const cls = member.parent as ClassLikeDeclaration;
  const owner = writtenOwner(cls);
  const abstract = !isClassExpression(cls) && isAbstractNode(cls);
  const field = isPropertyDeclaration(member);
  const body = field ? member.initializer : (member as FunctionLikeDeclaration).body;
  if (body !== undefined) {
    const plain = field && !holdsFunction(member);
    const or =
      abstract && (plain || !field)
        ? `, or remove the ${plain ? 'initializer' : 'body'} and let each class that extends ` +
          `"${owner}" write it.`
        : '.';
    return {
      message:
        `"${owner}.${name}" is abstract and has ${plain ? 'an initializer' : 'a body'}; remove ` +
        `"abstract"${or}`,
      withhold: false,
    };
  }
  if (field) return undefined;
  const written = bodiesOf(cls, member, name).find((m) => !isAbstractNode(m));
  if (isMethodDeclaration(member) && written !== undefined) {
    return {
      message:
        `A signature of "${owner}.${name}" is abstract, and its body is not; ` +
        (member.pos < written.pos ? `remove "abstract".` : `remove the signature.`),
      withhold: false,
    };
  }
  if (abstract) return undefined;
  return {
    message: isClassExpression(cls)
      ? `"${owner}.${name}" is abstract, and the class a mixin returns cannot be; remove ` +
        `"abstract" and give "${name}" a body.`
      : `"${owner}.${name}" is abstract, and "${owner}" is not; mark "${owner}" abstract, or ` +
        `remove "abstract" and give "${name}" a body.`,
    withhold: true,
  };
}

export function memberShapeSentences(cls: ClassLikeDeclaration): { at: Node; message: string }[] {
  const owner = writtenOwner(cls);
  const out: { at: Node; message: string }[] = [];
  const withBody = new Set<string>();
  const signed = new Set<string>();
  let ctor = false;
  for (const member of cls.members) {
    if (isConstructorDeclaration(member)) {
      if (member.body === undefined) continue;
      if (ctor) {
        out.push({
          at: member,
          message:
            `"${wholeClassName(cls)}" declares two constructors; a shader function has ` +
            `one body.`,
        });
      }
      ctor = true;
      continue;
    }
    const written = declaredNameOf(member);
    const name = written === undefined ? undefined : writtenMemberName(written);
    if (written === undefined || name === undefined) continue;
    const key = `${isStaticMember(member) ? 'static ' : ''}${name}`;
    const refusal = abstractRefusal(member, name);
    const body = isPropertyDeclaration(member)
      ? member.initializer
      : (member as FunctionLikeDeclaration).body;
    if (refusal !== undefined && (body !== undefined || !signed.has(key))) {
      if (body === undefined) signed.add(key);
      out.push({ at: written, message: refusal.message });
    }
    const kind = isMethodDeclaration(member)
      ? 'method'
      : isGetAccessorDeclaration(member)
        ? 'get'
        : isSetAccessorDeclaration(member)
          ? 'set'
          : isPropertyDeclaration(member) && holdsFunction(member) && !isStaticMember(member)
            ? 'method'
            : undefined;
    if (kind === undefined || body === undefined) continue;
    const slot = `${kind} ${key}`;
    if (!withBody.has(slot)) {
      withBody.add(slot);
      continue;
    }
    out.push({
      at: written,
      message: kind === 'method' ? twoBodies(owner, name) : twoHalves(owner, name, kind),
    });
  }
  return out;
}

export function withUnimplementedAbstracts(
  structs: readonly CollectedStruct[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): CollectedStruct[] {
  const missing = new Map<ClassDeclaration, Set<string>>();
  const check = (node: ClassDeclaration): void => {
    if (node.name === undefined || isAbstractNode(node) || missing.has(node)) return;
    const cls = node.name.text;
    const names = new Set<string>();
    const owners = new Set<string>();
    const seen = new Set<ClassDeclaration>([node]);
    let above = baseClassOf(node);
    while (above !== undefined && !seen.has(above)) {
      seen.add(above);
      for (const m of above.members) {
        if (!isMethodDeclaration(m) && !isAccessorDeclaration(m)) continue;
        const name = writtenMemberName(m.name);
        if (name === undefined || names.has(name) || m.body !== undefined) continue;
        const nearest = memberDeclarationInChain(node, name, false);
        if (nearest === undefined || !isAbstractNode(nearest) || nearest.parent === node) continue;
        if (!isClassElement(nearest) || !isAbstractNode(nearest.parent)) continue;
        if (bodiesOf(nearest.parent as ClassLikeDeclaration, nearest, name).length > 0) continue;
        names.add(name);
        owners.add((nearest.parent as ClassDeclaration).name?.text ?? '');
      }
      above = baseClassOf(above);
    }
    missing.set(node, names);
    if (names.size === 0) return;
    const list = (xs: Set<string>): string =>
      [...xs]
        .map((x) => `"${x}"`)
        .join(', ')
        .replace(/, ([^,]*)$/, ' and $1');
    diagnostics.push(
      classDiag(
        sourceFile,
        node.name,
        `"${cls}" does not implement ${list(names)}, which ${list(owners)} ` +
          `${owners.size === 1 ? 'declares' : 'declare'} abstract; write ` +
          `${names.size === 1 ? list(names) : 'each'} in "${cls}".`,
      ),
    );
  };
  for (const s of structs) if (s.classNode !== undefined) check(s.classNode);
  return structs.map((s): CollectedStruct => {
    const names = s.classNode === undefined ? undefined : missing.get(s.classNode);
    if (names === undefined || names.size === 0) return s;
    return {
      ...s,
      withheld: new Set([...(s.withheld ?? []), ...[...names].map(emittedMemberName)]),
    };
  });
}
