import { ts } from '../api/index.js';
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

type OverrideKind = 'field' | 'field that holds a function' | 'method' | 'accessor';

function overrideKindOf(d: ts.ClassElement | ts.ParameterDeclaration): OverrideKind | undefined {
  if (ts.isParameter(d)) return 'field';
  if (ts.isPropertyDeclaration(d))
    return holdsFunction(d) ? 'field that holds a function' : 'field';
  if (ts.isMethodDeclaration(d)) return 'method';
  if (ts.isGetAccessorDeclaration(d) || ts.isSetAccessorDeclaration(d)) return 'accessor';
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
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const ownerOf = (d: ts.ClassElement | ts.ParameterDeclaration): string => {
    const cls = ts.isParameter(d) ? d.parent.parent : d.parent;
    return ts.isClassLike(cls) && cls.name !== undefined ? cls.name.text : '';
  };
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    if (!ts.isClassDeclaration(node) || node.name === undefined) return;
    const base = baseClassOf(node);
    if (base === undefined) return;
    const cls = node.name.text;
    const said = new Set<string>();
    const check = (name: string, mine: OverrideKind, at: ts.Node): void => {
      if (said.has(name) || isPrivateName(name)) return;
      const prior = memberDeclarationInChain(base, name, false);
      const theirs = prior === undefined ? undefined : overrideKindOf(prior);
      if (prior === undefined || theirs === undefined) return;
      const abstract =
        (ts.getCombinedModifierFlags(prior as ts.Declaration) & ts.ModifierFlags.Abstract) !== 0;
      if (mayOverride(mine, theirs, abstract)) return;
      said.add(name);
      const owner = ownerOf(prior);
      const type = ts.isPropertyDeclaration(prior) ? prior.type?.getText(sourceFile) : undefined;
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
      if (ts.isConstructorDeclaration(m)) {
        for (const p of m.parameters) {
          if (ts.isIdentifier(p.name) && ts.isParameterPropertyDeclaration(p, m)) {
            check(p.name.text, 'field', p.name);
          }
        }
        continue;
      }
      if (m.name === undefined || isStaticMember(m)) continue;
      const name = writtenMemberName(m.name);
      const mine = overrideKindOf(m);
      if (name !== undefined && mine !== undefined) check(name, mine, m.name);
    }
    const walk = (n: ts.Node): void => {
      if (ts.isClassLike(n) || ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n)) return;
      if (ts.isPropertyAccessExpression(n) && n.expression.kind === ts.SyntaxKind.SuperKeyword) {
        const name = n.name.text;
        const prior = memberDeclarationInChain(base, name, false);
        if (prior !== undefined && ts.isPropertyDeclaration(prior) && holdsFunction(prior)) {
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
      ts.forEachChild(n, walk);
    };
    for (const m of node.members) if (!isStaticMember(m)) ts.forEachChild(m, walk);
  };
  visit(sourceFile);
}

function wholeClassName(cls: ts.ClassLikeDeclaration): string {
  return ts.isClassDeclaration(cls) ? qualifiedParts(cls).join('.') : writtenOwner(cls);
}

const isAbstractNode = (n: ts.Node): boolean =>
  (ts.getCombinedModifierFlags(n as ts.Declaration) & ts.ModifierFlags.Abstract) !== 0;

const bodiesOf = (
  cls: ts.ClassLikeDeclaration,
  member: ts.ClassElement,
  name: string,
): ts.ClassElement[] =>
  cls.members.filter(
    (m) =>
      m.kind === member.kind &&
      (m as ts.FunctionLikeDeclaration).body !== undefined &&
      m.name !== undefined &&
      writtenMemberName(m.name) === name &&
      isStaticMember(m) === isStaticMember(member),
  );

export function abstractRefusal(
  member: ts.ClassElement,
  name: string,
): { message: string; withhold: boolean } | undefined {
  if (!isAbstractNode(member)) return undefined;
  const cls = member.parent as ts.ClassLikeDeclaration;
  const owner = writtenOwner(cls);
  const abstract = !ts.isClassExpression(cls) && isAbstractNode(cls);
  const field = ts.isPropertyDeclaration(member);
  const body = field ? member.initializer : (member as ts.FunctionLikeDeclaration).body;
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
  if (ts.isMethodDeclaration(member) && written !== undefined) {
    return {
      message:
        `A signature of "${owner}.${name}" is abstract, and its body is not; ` +
        (member.pos < written.pos ? `remove "abstract".` : `remove the signature.`),
      withhold: false,
    };
  }
  if (abstract) return undefined;
  return {
    message: ts.isClassExpression(cls)
      ? `"${owner}.${name}" is abstract, and the class a mixin returns cannot be; remove ` +
        `"abstract" and give "${name}" a body.`
      : `"${owner}.${name}" is abstract, and "${owner}" is not; mark "${owner}" abstract, or ` +
        `remove "abstract" and give "${name}" a body.`,
    withhold: true,
  };
}

export function memberShapeSentences(
  cls: ts.ClassLikeDeclaration,
): { at: ts.Node; message: string }[] {
  const owner = writtenOwner(cls);
  const out: { at: ts.Node; message: string }[] = [];
  const withBody = new Set<string>();
  const signed = new Set<string>();
  let ctor = false;
  for (const member of cls.members) {
    if (ts.isConstructorDeclaration(member)) {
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
    const name = member.name === undefined ? undefined : writtenMemberName(member.name);
    if (name === undefined) continue;
    const key = `${isStaticMember(member) ? 'static ' : ''}${name}`;
    const refusal = abstractRefusal(member, name);
    const body = ts.isPropertyDeclaration(member)
      ? member.initializer
      : (member as ts.FunctionLikeDeclaration).body;
    if (refusal !== undefined && (body !== undefined || !signed.has(key))) {
      if (body === undefined) signed.add(key);
      out.push({ at: member.name ?? member, message: refusal.message });
    }
    const kind = ts.isMethodDeclaration(member)
      ? 'method'
      : ts.isGetAccessorDeclaration(member)
        ? 'get'
        : ts.isSetAccessorDeclaration(member)
          ? 'set'
          : ts.isPropertyDeclaration(member) && holdsFunction(member) && !isStaticMember(member)
            ? 'method'
            : undefined;
    if (kind === undefined || body === undefined || member.name === undefined) continue;
    const slot = `${kind} ${key}`;
    if (!withBody.has(slot)) {
      withBody.add(slot);
      continue;
    }
    out.push({
      at: member.name,
      message: kind === 'method' ? twoBodies(owner, name) : twoHalves(owner, name, kind),
    });
  }
  return out;
}

export function withUnimplementedAbstracts(
  structs: readonly CollectedStruct[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): CollectedStruct[] {
  const missing = new Map<ts.ClassDeclaration, Set<string>>();
  const check = (node: ts.ClassDeclaration): void => {
    if (node.name === undefined || isAbstractNode(node) || missing.has(node)) return;
    const cls = node.name.text;
    const names = new Set<string>();
    const owners = new Set<string>();
    const seen = new Set<ts.ClassDeclaration>([node]);
    let above = baseClassOf(node);
    while (above !== undefined && !seen.has(above)) {
      seen.add(above);
      for (const m of above.members) {
        if (!ts.isMethodDeclaration(m) && !ts.isAccessor(m)) continue;
        const name = writtenMemberName(m.name);
        if (name === undefined || names.has(name) || m.body !== undefined) continue;
        const nearest = memberDeclarationInChain(node, name, false);
        if (nearest === undefined || !isAbstractNode(nearest) || nearest.parent === node) continue;
        if (!ts.isClassElement(nearest) || !isAbstractNode(nearest.parent)) continue;
        if (bodiesOf(nearest.parent as ts.ClassLikeDeclaration, nearest, name).length > 0) continue;
        names.add(name);
        owners.add((nearest.parent as ts.ClassDeclaration).name?.text ?? '');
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
