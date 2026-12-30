import type { ConstructorDeclaration, Identifier } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isIdentifier,
  isParameterPropertyDeclaration,
} from 'typescript/ast/is';
import { isReadonlyMember, keywordAccessOf } from '../class-names/member-modifiers.js';
import { recordDeclaration } from '../symbols.js';
import type { ClassBuild } from './class-build.js';
import { parameterPropertyField } from './field-shapes.js';

export function collectConstructor(build: ClassBuild, member: ConstructorDeclaration): void {
  if (!member.body) return;
  if (build.ctor !== undefined) return;
  build.ctor = member;
  const owner = member.parent;
  if (!isClassLikeDeclaration(owner)) throw new Error('a constructor belongs to a class');
  const { sourceFile, diagnostics, symbols } = build.state;
  for (const p of member.parameters) {
    if (!isParameterPropertyDeclaration(p, member)) continue;
    const field = parameterPropertyField(p, build.shownName, sourceFile, diagnostics);
    if (field === undefined) {
      if (isIdentifier(p.name)) build.withheld.add(p.name.text);
      continue;
    }
    if (!build.claimField(field.name, p.name)) continue;
    if (!build.claimKind(field.name, 'field', p.name, field.name)) continue;
    build.fields.push(field);
    build.paramProps.push({ ...field, init: p.name as Identifier });
    if (isReadonlyMember(p)) build.readonlyFields.set(field.name, owner);
    const access = keywordAccessOf(p);
    if (access !== undefined) {
      build.restrictedFields.set(field.name, { access, owner });
    }
    recordDeclaration(symbols, sourceFile, p.name, {
      name: field.name,
      kind: 'field',
      type: field.type,
      struct: build.structName,
    });
  }
}
