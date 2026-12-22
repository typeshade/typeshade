import type { ClassElement, ClassLikeDeclaration, Expression, SourceFile } from 'typescript/ast';
import { isClassLikeDeclaration, isNumericLiteral, isPropertyDeclaration } from 'typescript/ast/is';
import { writtenStaticFields } from '../class-names.js';
import { writtenMemberName } from '../class-names/member-names.js';
import { declaredNameOf } from '../syntax/declared-name.js';
import { baseClassOf, fileClasses, isStaticMember, type MemberOwner } from './class-members.js';
import { skipParenNodes, writtenTypeText } from './written-syntax.js';

const DEPTH = 32;

function staticsNamed(c: ClassLikeDeclaration, name: string): readonly ClassElement[] {
  return c.members.filter((m) => {
    const written = declaredNameOf(m);
    return isStaticMember(m) && written !== undefined && writtenMemberName(written) === name;
  });
}

function constantInitializer(
  m: ClassElement,
  c: ClassLikeDeclaration,
  name: string,
  sourceFile: SourceFile,
): Expression | undefined {
  if (!isPropertyDeclaration(m) || m.initializer === undefined || c.name === undefined) {
    return undefined;
  }
  if (writtenStaticFields(sourceFile).has(`${c.name.text}.${name}`)) return undefined;
  const typed = writtenTypeText(m, sourceFile) !== undefined;
  return typed && !isNumericLiteral(skipParenNodes(m.initializer)) ? undefined : m.initializer;
}

export function constantStaticsRead(
  owner: MemberOwner | undefined,
  name: string,
  sourceFile: SourceFile,
): readonly Expression[] | undefined {
  if (owner === undefined || owner === 'value' || !owner.static) return undefined;
  if (!isClassLikeDeclaration(owner.cls)) return undefined;
  let holder: ClassLikeDeclaration | undefined = owner.cls;
  for (let i = 0; holder !== undefined && staticsNamed(holder, name).length === 0; i++) {
    holder = i < DEPTH ? baseClassOf(holder) : undefined;
  }
  if (holder === undefined) return undefined;
  const found: (Expression | undefined)[] = [];
  const collect = (c: ClassLikeDeclaration, depth: number): void => {
    if (depth > DEPTH) return void found.push(undefined);
    found.push(...staticsNamed(c, name).map((m) => constantInitializer(m, c, name, sourceFile)));
    for (const s of fileClasses(sourceFile).subclasses.get(c) ?? []) collect(s, depth + 1);
  };
  collect(holder, 0);
  const values = found.filter((e) => e !== undefined);
  return values.length === found.length ? values : undefined;
}
