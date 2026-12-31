import type { ArrowFunction, FunctionExpression, Node, PropertyDeclaration } from 'typescript/ast';
import { isClassLikeDeclaration } from 'typescript/ast/is';
import type { StructField } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { structT } from '../../../core/ir/types.js';
import { attributeSiteOf, attributeTextOf } from '../attribute.js';
import { attributesOf } from '../attribute-types.js';
import { hasNoWrittenType } from '../abstract-const.js';
import { checkAttributeName } from '../builtin-check.js';
import { isUntypedBuiltin } from '../builtin-type-form.js';
import { emittedMemberName, isPrivateName } from '../class-names/member-names.js';
import {
  isReadonlyMember,
  isStaticMember,
  keywordAccessOf,
} from '../class-names/member-modifiers.js';
import { writtenStaticFields } from '../class-names.js';
import { writtenHolderSentence } from '../function-constants/held-writes.js';
import { writtenUnder } from '../syntax/written-under.js';
import { writtenText } from '../context.js';
import { initializerType } from '../initializer-type.js';
import { isIntegerLiteralTree } from '../lit-coerce.js';
import { markOmittableField } from '../optional.js';
import { recordDeclaration } from '../symbols.js';
import { mapTsTypeToShaderType, writesRefusedType } from '../type-map.js';
import { isGroupType } from '../bindings/group-type.js';
import type { ClassBuild } from './class-build.js';
import { classDiag, diag } from './diagnostics.js';
import { twoBodies } from './class-wording.js';
import { setEntryAttributes } from './entry-io.js';
import { inferredFieldType } from './field-shapes.js';
import { optionalFieldType } from './optional-field.js';
import { optionalMarkOf } from './optional-mark.js';

function isWritten(member: PropertyDeclaration, memberName: string): boolean {
  const cls = member.parent;
  return (
    isClassLikeDeclaration(cls) &&
    writtenStaticFields(member.getSourceFile()).has(`${cls.name?.text ?? ''}.${memberName}`)
  );
}

export function functionFieldRefusal(
  member: PropertyDeclaration,
  fn: ArrowFunction | FunctionExpression,
  structName: string,
  memberName: string,
): { at: Node; message: string } | undefined {
  const shown = `${structName}.${memberName}`;
  if (isStaticMember(member) && isWritten(member, memberName)) {
    return { at: member, message: writtenHolderSentence(shown) };
  }
  if ((fn.typeParameters?.length ?? 0) > 0) {
    return {
      at: fn,
      message:
        `"${shown}" is a field that holds a generic function, which is not supported yet; ` +
        `write it as a generic method of the class.`,
    };
  }
  return undefined;
}

export function collectFunctionField(
  build: ClassBuild,
  member: PropertyDeclaration,
  memberName: string,
): void {
  const fn = writtenUnder(member.initializer!) as ArrowFunction | FunctionExpression;
  const why = functionFieldRefusal(member, fn, build.structName, memberName);
  if (why !== undefined) {
    build.state.diagnostics.push(classDiag(build.state.sourceFile, why.at, why.message));
    build.withheldFunctions.add(emittedMemberName(memberName));
    return;
  }
  const twice = twoBodies(build.ownerOf(member), memberName);
  const shownAs = build.shownMember(member, memberName);
  if (!build.claimFunction(emittedMemberName(memberName), shownAs, member.name, twice)) return;
  if (!build.claimKind(memberName, 'method', member.name, memberName)) return;
  if (isStaticMember(member)) build.staticFunctions++;
  build.methods.push(fn);
}

export function collectStaticField(
  build: ClassBuild,
  member: PropertyDeclaration,
  memberName: string,
): void {
  const { structName } = build;
  if (!build.claimKind(`static ${memberName}`, 'field', member.name, memberName)) return;
  const emitted = emittedMemberName(memberName);
  const prior = build.staticFieldNames.get(emitted);
  if (prior !== undefined) {
    build.state.diagnostics.push(
      classDiag(
        build.state.sourceFile,
        member.name,
        prior === memberName
          ? `Static field "${memberName}" is declared twice on "${structName}"; a class has ` +
              `one static member of a name.`
          : `"${structName}.${prior}" and "${structName}.${memberName}" would both be the ` +
              `module constant "${structName}_${emitted}": a private name is emitted ` +
              `without its "#". Rename one of them.`,
      ),
    );
    return;
  }
  build.staticFieldNames.set(emitted, memberName);
  build.staticFields++;
}

function fieldTypeOf(
  build: ClassBuild,
  member: PropertyDeclaration,
  memberName: string,
): { mapped: ShaderType | undefined; type: ShaderType | undefined } {
  const { sourceFile, diagnostics } = build.state;
  const projected =
    member.type !== undefined &&
    member.initializer !== undefined &&
    isIntegerLiteralTree(member.initializer) &&
    hasNoWrittenType(member, sourceFile);
  const mapped =
    member.type && !projected
      ? (mapTsTypeToShaderType(member.type, sourceFile, diagnostics) ??
        (writesRefusedType(member.type, sourceFile) ||
        isGroupType(member.type) ||
        isUntypedBuiltin(member.type, sourceFile)
          ? undefined
          : structT(writtenText(member.type))))
      : member.initializer !== undefined
        ? (inferredFieldType(
            member,
            build.structName,
            emittedMemberName(memberName),
            sourceFile,
            diagnostics,
          ) ?? initializerType(member.initializer, sourceFile))
        : undefined;
  const type = optionalFieldType(
    mapped,
    optionalMarkOf(member),
    memberName,
    build.shownName,
    sourceFile,
    diagnostics,
  );
  return { mapped, type };
}

function refuseUntypedField(
  build: ClassBuild,
  member: PropertyDeclaration,
  memberName: string,
): void {
  const { sourceFile, diagnostics } = build.state;
  const { shownName } = build;
  diagnostics.push(
    diag(
      sourceFile,
      member.name,
      member.initializer === undefined
        ? `Field "${memberName}" on "${shownName}" needs a type: write "${memberName}: T".`
        : `Field "${memberName}" on "${shownName}" needs a type, which ` +
            `"${member.initializer.getText(sourceFile)}" does not name. Write ` +
            `"${memberName}: T = ...".`,
    ),
  );
}

export function collectInstanceField(
  build: ClassBuild,
  member: PropertyDeclaration,
  memberName: string,
): void {
  const { sourceFile, diagnostics, symbols } = build.state;
  let unknownAttribute = false;
  for (const d of attributesOf(member)) {
    if (checkAttributeName(diagnostics, sourceFile, d, 'a struct field')) unknownAttribute = true;
    const text = attributeTextOf(d, sourceFile);
    if (/@align/.test(text)) {
      diagnostics.push(diag(sourceFile, attributeSiteOf(d), `@align on a field is not applied.`));
    }
  }
  const { mapped, type } = fieldTypeOf(build, member, memberName);
  if (type !== undefined && optionalMarkOf(member) !== undefined) {
    markOmittableField(sourceFile, build.structName, emittedMemberName(memberName));
  }
  if (!type) {
    build.withheld.add(emittedMemberName(memberName));
    if (member.type === undefined && mapped === undefined) {
      refuseUntypedField(build, member, memberName);
    }
    return;
  }
  if (!build.claimField(memberName, member.name)) return;
  if (!build.claimKind(memberName, 'field', member.name, memberName)) return;
  const owner = member.parent;
  if (!isClassLikeDeclaration(owner)) throw new Error('a field belongs to a class');
  if (isPrivateName(memberName)) {
    build.privateFields.set(emittedMemberName(memberName), { written: memberName, owner });
  }
  if (isReadonlyMember(member)) build.readonlyFields.set(emittedMemberName(memberName), owner);
  const access = keywordAccessOf(member);
  if (access !== undefined) {
    build.restrictedFields.set(emittedMemberName(memberName), { access, owner });
  }
  const field: StructField = { name: emittedMemberName(memberName), type };
  setEntryAttributes(field, member, type, sourceFile, diagnostics, unknownAttribute);
  build.fields.push(field);
  if (member.initializer !== undefined) {
    build.fieldInits.push({ name: field.name, type: field.type, init: member.initializer });
  }
  recordDeclaration(symbols, sourceFile, member.name, {
    name: field.name,
    kind: 'field',
    type: field.type,
    struct: build.structName,
  });
}
