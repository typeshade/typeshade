import {
  promoteClassValues,
  inferredFieldType,
  parameterPropertyField,
  methodOfField,
  signatureFields,
} from './structs/field-shapes.js';
export { inferredFieldOf } from './structs/field-shapes.js';
import ts from 'typescript';
import { attributeDecoratorsOf } from './attribute-types.js';
import type { StructDecl, StructField } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { structT } from '../../core/ir/types.js';
import { isIntegerLiteralTree } from './lit-coerce.js';
import { hasNoWrittenType } from './abstract-const.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { isUntypedBuiltin } from './builtin-type-form.js';
import {
  aliasTargetsOf,
  mapTsTypeToShaderType,
  refuseTypeName,
  setRefusedGenerics,
  writesRefusedType,
} from './type-map.js';
import {
  emittedMemberName,
  holdsFunction,
  isPrivateName,
  isReadonlyMember,
  isStaticMember,
  keywordAccessOf,
  writtenMemberName,
} from './class-names.js';
import { recordDeclaration, type DeclaredSymbolSink } from './symbols.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic, noteUse } from './diagnostic.js';
import { checkAttributeName } from './builtin-check.js';
import { isMixinDeclaration, mixedMembers, returnedClass } from './mixins.js';
import { pushTypeArguments } from './generics.js';
import { authorTypeText, useWrittenStructs, writtenText, type StructOrigin } from './context.js';
import { genericClasses, writtenInstances, type StructInstance } from './generic-structs.js';
import {
  eachNamespaceStatement,
  namespaceMemberName,
  refuseNamespaceStatement,
} from './namespaces.js';
import { markOmittableField } from './optional.js';
import { optionalFieldType } from './structs/optional-field.js';
import type {
  CollectedStruct,
  StructSpelling,
  RestrictedField,
  PrivateField,
  FieldInit,
  ClassMembers,
} from './struct-model.js';
import { initializerType } from './initializer-type.js';
import type { Candidate } from './structs/candidate.js';
import { classDiag, diag } from './structs/diagnostics.js';
import { refuseStructCycles } from './structs/cycles.js';
import { INTERPOLATE_PLACE, INVARIANT_PLACE } from './structs/io-place-messages.js';
import { a, writtenOwner, twoBodies, twoHalves } from './structs/class-wording.js';
import { reachableCandidates, basesOf, applyInheritance } from './structs/inheritance.js';
import {
  checkOverrideKinds,
  abstractRefusal,
  memberShapeSentences,
  withUnimplementedAbstracts,
} from './structs/abstract-checks.js';
import { checkUncollectedIo, setEntryAttributes, checkLocationSlots } from './structs/entry-io.js';
import { memberNameDiag } from './structs/member-name-diag.js';
export { hasRefusedIoAttribute } from './structs/entry-io.js';
export {
  checkOverrideKinds,
  abstractRefusal,
  memberShapeSentences,
  withUnimplementedAbstracts,
} from './structs/abstract-checks.js';

export const emittedStructDecls = (structs: readonly CollectedStruct[]): StructDecl[] =>
  structs.filter((s) => !s.namespace).map((s) => s.decl);

export function collectStructs(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
): CollectedStruct[] {
  const genericParams = genericClasses(sourceFile);
  const instances = writtenInstances(
    sourceFile,
    genericParams,
    (node) => mapTsTypeToShaderType(node, sourceFile, undefined),
    diagnostics,
  );
  useWrittenStructs(classStructs(sourceFile, genericParams, instances));
  const candidates = collectCandidates(sourceFile);
  const reachable = reachableCandidates(sourceFile, candidates);
  const refusedGenerics = refuseGenericsOf(sourceFile, candidates);
  const out: CollectedStruct[] = [];
  const declared = new Set<string>();
  const nodeOf = new Map<string, ts.Node>();

  const add = (
    name: string,
    node: ts.Node,
    fields: StructField[],
    spelling: StructSpelling,
    before: number,
    members?: ClassMembers,
    isNamespace?: true,
    bases: readonly string[] = [],
    isAbstract?: true,
    binding?: ReadonlyMap<string, ShaderType>,
    klass?: {
      node: ts.ClassDeclaration;
      privateFields: ReadonlyMap<string, PrivateField>;
      withheld: ReadonlySet<string>;
      withheldFunctions: ReadonlySet<string>;
      readonlyFields: ReadonlyMap<string, ts.ClassLikeDeclaration>;
      restrictedFields: ReadonlyMap<string, RestrictedField>;
      staticHolder?: string;
    },
    withheld: ReadonlySet<string> = klass?.withheld ?? new Set(),
  ): void => {
    const fromClass =
      klass === undefined
        ? withheld.size > 0
          ? { withheld }
          : {}
        : {
            classNode: klass.node,
            ...(klass.staticHolder !== undefined ? { staticHolder: klass.staticHolder } : {}),
            ...(klass.privateFields.size > 0 ? { privateFields: klass.privateFields } : {}),
            ...(klass.withheld.size > 0 ? { withheld: klass.withheld } : {}),
            ...(klass.withheldFunctions.size > 0
              ? { withheldFunctions: klass.withheldFunctions }
              : {}),
            ...(klass.readonlyFields.size > 0 ? { readonlyFields: klass.readonlyFields } : {}),
            ...(klass.restrictedFields.size > 0
              ? { restrictedFields: klass.restrictedFields }
              : {}),
          };
    if (declared.has(name)) {
      diagnostics.push(
        makeDiagnostic(sourceFile, node, duplicateStructMessage(name), TS_CODES.DUPLICATE_SYMBOL),
      );
      return;
    }
    if (fields.length === 0 && isNamespace) {
      declared.add(name);
      out.push({
        decl: { name, fields },
        packing: 'wgsl',
        spelling,
        namespace: true,
        ...(bases.length > 0 ? { bases } : {}),
        ...(members !== undefined ? { members } : {}),
        ...(binding !== undefined ? { binding } : {}),
        ...fromClass,
      });
      return;
    }
    if (fields.length === 0 && bases.length === 0 && (spelling !== 'class' || withheld.size > 0)) {
      if (withheld.size > 0 && diagnostics.length === before) refuseTypeName(sourceFile, name);
      if (diagnostics.length === before && withheld.size === 0) {
        diagnostics.push(
          diag(
            sourceFile,
            node,
            `Struct "${authorTypeText(structT(name))}" has no fields. WGSL requires a struct to ` +
              `declare at least one member, so an empty one cannot be emitted.` +
              (members !== undefined && (members.methods.length > 0 || members.accessors.length > 0)
                ? ` A class holding only functions is not a struct; write them as functions.`
                : ''),
          ),
        );
      }
      return;
    }
    declared.add(name);
    nodeOf.set(name, node);
    out.push({
      decl: { name, fields },
      packing: 'wgsl',
      spelling,
      ...(members !== undefined ? { members } : {}),
      ...(bases.length > 0 ? { bases } : {}),
      ...(isAbstract ? { abstract: isAbstract } : {}),
      ...(binding !== undefined ? { binding } : {}),
      ...fromClass,
    });
  };

  reportUnusedDuplicates(sourceFile, reachable, diagnostics);
  const seen: { stmt: ts.Statement; prefix: string }[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    seen.push({ stmt, prefix });
  });
  const said = new Set<ts.Node>();
  const checked = new Set<ts.ClassLikeDeclaration>();
  const refusedFunctions = new Map<string, ReadonlySet<string>>();
  const checkMembers = (cls: ts.ClassLikeDeclaration): void => {
    if (checked.has(cls)) return;
    checked.add(cls);
    for (const { at, message } of memberShapeSentences(cls)) {
      said.add(at);
      diagnostics.push(classDiag(sourceFile, at, message));
    }
  };
  for (const { stmt, prefix } of seen) {
    if (ts.isFunctionDeclaration(stmt) && isMixinDeclaration(stmt)) {
      const body = returnedClass(stmt);
      if (body !== undefined) checkMembers(body);
      continue;
    }
    const candidate = candidateOf(stmt);
    if (candidate) {
      if (prefix !== '') {
        refuseNamespaceStatement(stmt, prefix, sourceFile, diagnostics);
        continue;
      }
      if (candidate.generic) {
        if (refusedGenerics.has(candidate.name)) {
          const refusal = diag(sourceFile, candidate.nameNode, genericCandidateMessage(candidate));
          noteTypeUses([refusal], stmt, candidate.name, sourceFile);
          diagnostics.push(refusal);
        }
        continue;
      }
      if (!reachable.has(candidate.name)) {
        for (const member of candidate.members) {
          if (ts.isPropertySignature(member)) checkUncollectedIo(member, sourceFile, diagnostics);
        }
        if (exportsDeclaration(sourceFile, stmt, candidate.name))
          checkUnusedExportedIo(candidate, sourceFile, diagnostics);
        continue;
      }
      const heritage = basesOf(candidate.name, candidate.heritage, sourceFile, diagnostics);
      if (heritage === undefined) continue;
      const before = diagnostics.length;
      recordDeclaration(symbols, sourceFile, candidate.nameNode, {
        name: candidate.name,
        kind: 'struct',
        type: structT(candidate.name),
      });
      const withheld = new Set<string>();
      add(
        candidate.name,
        candidate.nameNode,
        signatureFields(
          candidate.members,
          candidate.name,
          sourceFile,
          diagnostics,
          symbols,
          withheld,
        ),
        candidate.spelling,
        before,
        undefined,
        undefined,
        heritage.bases,
        undefined,
        undefined,
        undefined,
        withheld,
      );
      if (diagnostics.length > before)
        noteTypeUses(diagnostics.slice(before), stmt, candidate.name, sourceFile);
      continue;
    }
    if (!ts.isClassDeclaration(stmt) || !stmt.name) continue;
    checkMembers(stmt);
    const declared = stmt.name;
    const written = prefix === '' ? declared.text : namespaceMemberName(prefix, declared.text);
    const cases: readonly StructInstance[] = genericParams.has(written)
      ? (instances.get(written) ?? [])
      : [{ name: written, binding: undefined }];
    if (cases.length === 0) {
      const parameters = new Set((stmt.typeParameters ?? []).map((p) => p.name.text));
      for (const member of stmt.members) {
        if (ts.isPropertyDeclaration(member) && !isStaticMember(member) && !holdsFunction(member)) {
          checkUncollectedIo(member, sourceFile, diagnostics, parameters);
        }
      }
    }
    for (const instance of cases) {
      const structName = instance.name;
      const shownName = authorTypeText(structT(structName));
      const unbind = pushTypeArguments(instance.binding);
      try {
        recordDeclaration(symbols, sourceFile, stmt.name, {
          name: structName,
          kind: 'struct',
          type: structT(structName),
        });
        for (const d of stmt.modifiers ?? []) {
          if (!ts.isDecorator(d)) continue;
          checkAttributeName(diagnostics, sourceFile, d, 'a class');
          const text = d.getText(sourceFile);
          if (/@std140/.test(text) || /@align/.test(text)) {
            diagnostics.push(
              diag(sourceFile, d, `${text.split('(')[0]} on a class is not applied.`),
            );
          }
          if (/@compute|@vertex|@fragment/.test(text)) {
            diagnostics.push(diag(sourceFile, d, `${text} does not belong on a data class.`));
          }
        }
        const heritage = basesOf(structName, stmt.heritageClauses, sourceFile, diagnostics);
        if (heritage === undefined) continue;
        for (const body of heritage.bodies) checkMembers(body);
        const bases = heritage.bases;
        const isAbstract =
          (stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword) ?? false) ||
          undefined;
        const before = diagnostics.length;
        const fields: StructField[] = [];
        let staticFunctions = 0;
        let staticFields = 0;
        const methods: ts.MethodDeclaration[] = [];
        const accessors: ts.AccessorDeclaration[] = [];
        const fieldInits: FieldInit[] = [];
        const paramProps: string[] = [];
        const privateFields = new Map<string, PrivateField>();
        const withheld = new Set<string>();
        const readonlyFields = new Map<string, ts.ClassLikeDeclaration>();
        const restrictedFields = new Map<string, RestrictedField>();
        let ctor: ts.ConstructorDeclaration | undefined;
        const functionNames = new Map<string, string>();
        const withheldFunctions = new Set<string>();
        const refused = new Set<string>();
        let sentences = 0;
        const sayOnce = (at: ts.Node, message: string): void => {
          if (said.has(at)) return;
          said.add(at);
          sentences++;
          diagnostics.push(classDiag(sourceFile, at, message));
        };
        const ownerOf = (member: ts.ClassElement): string =>
          writtenOwner(member.parent as ts.ClassLikeDeclaration);
        const shownMember = (
          member: ts.ClassElement,
          name: string,
          half?: 'get' | 'set',
        ): string => {
          const kind = `${isStaticMember(member) ? 'static ' : ''}${half ? `${half}ter ` : ''}`;
          return `${kind === '' ? '' : `the ${kind}`}"${ownerOf(member)}.${name}"`;
        };
        const claimFunction = (
          suffix: string,
          shownAs: string,
          at: ts.Node,
          twice: string,
        ): boolean => {
          const prior = functionNames.get(suffix);
          if (prior === undefined) {
            functionNames.set(suffix, shownAs);
            return true;
          }
          withheldFunctions.add(suffix);
          refused.add(suffix);
          sayOnce(
            at,
            prior === shownAs
              ? twice
              : `${prior.replace(/^the/, 'The')} and ${shownAs} would be emitted under one ` +
                  `name. Rename one of them.`,
          );
          return false;
        };
        const withholdAbstract = (member: ts.ClassElement, name: string): void => {
          if (abstractRefusal(member, name)?.withhold === true) {
            refused.add(emittedMemberName(name));
          }
        };
        const fieldNames = new Map<string, string>();
        const staticFieldNames = new Map<string, string>();
        const claimField = (written: string, at: ts.Node): boolean => {
          const emitted = emittedMemberName(written);
          const prior = fieldNames.get(emitted);
          if (prior === undefined) {
            fieldNames.set(emitted, written);
            return true;
          }
          withheld.add(emitted);
          diagnostics.push(
            diag(
              sourceFile,
              at,
              prior === written
                ? `Field "${written}" is declared twice on "${shownName}"; a struct has one ` +
                    `member of a name.`
                : `"${shownName}" declares "${prior}" and "${written}", which would both be the ` +
                    `struct member "${emitted}": a private name is emitted without its "#". ` +
                    `Rename one of them.`,
            ),
          );
          return false;
        };
        const kinds = new Map<string, 'field' | 'method' | 'accessor'>();
        const claimKind = (
          key: string,
          kind: 'field' | 'method' | 'accessor',
          at: ts.Node,
          written: string,
        ): boolean => {
          const prior = kinds.get(key);
          if (prior === undefined || prior === kind) {
            kinds.set(key, kind);
            return true;
          }
          diagnostics.push(
            classDiag(
              sourceFile,
              at,
              `"${structName}.${written}" is declared as ${a(prior)} and as ${a(kind)}; a class ` +
                `member has one kind. Rename one of them.`,
            ),
          );
          return false;
        };
        for (const member of mixedMembers(
          heritage.bodies,
          stmt.members,
          sourceFile,
          diagnostics,
          shownName,
        )) {
          if (ts.isConstructorDeclaration(member)) {
            if (!member.body) continue;
            if (ctor !== undefined) continue;
            ctor = member;
            for (const p of member.parameters) {
              if (!ts.isParameterPropertyDeclaration(p, member)) continue;
              const field = parameterPropertyField(p, shownName, sourceFile, diagnostics);
              if (field === undefined) {
                if (ts.isIdentifier(p.name)) withheld.add(p.name.text);
                continue;
              }
              if (!claimField(field.name, p.name)) continue;
              if (!claimKind(field.name, 'field', p.name, field.name)) continue;
              fields.push(field);
              paramProps.push(field.name);
              if (isReadonlyMember(p)) readonlyFields.set(field.name, member.parent);
              const access = keywordAccessOf(p);
              if (access !== undefined) {
                restrictedFields.set(field.name, { access, owner: member.parent });
              }
              recordDeclaration(symbols, sourceFile, p.name, {
                name: field.name,
                kind: 'field',
                type: field.type,
                struct: structName,
              });
            }
            continue;
          }
          if (ts.isMethodDeclaration(member)) {
            const memberName = writtenMemberName(member.name);
            if (!member.body) {
              if (memberName !== undefined) withholdAbstract(member, memberName);
              continue;
            }
            const isStatic = isStaticMember(member);
            if (isStatic) staticFunctions++;
            if (memberName === undefined) {
              diagnostics.push(memberNameDiag(sourceFile, member, structName));
              continue;
            }
            const shownAs = shownMember(member, memberName);
            const twice = twoBodies(ownerOf(member), memberName);
            if (!claimFunction(emittedMemberName(memberName), shownAs, member.name, twice))
              continue;
            if (
              !claimKind(
                `${isStatic ? 'static ' : ''}${memberName}`,
                'method',
                member.name,
                memberName,
              )
            )
              continue;
            methods.push(member);
            continue;
          }
          if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
            const memberName = writtenMemberName(member.name);
            if (!member.body) {
              if (memberName !== undefined) withholdAbstract(member, memberName);
              continue;
            }
            const isStatic = isStaticMember(member);
            if (isStatic) staticFunctions++;
            if (memberName === undefined) {
              diagnostics.push(memberNameDiag(sourceFile, member, structName));
              continue;
            }
            const half = ts.isGetAccessorDeclaration(member) ? 'get' : 'set';
            const shownAs = shownMember(member, memberName, half);
            const twice = twoHalves(ownerOf(member), memberName, half);
            if (
              !claimFunction(
                `${half}_${emittedMemberName(memberName)}`,
                shownAs,
                member.name,
                twice,
              )
            )
              continue;
            if (
              !claimKind(
                `${isStatic ? 'static ' : ''}${memberName}`,
                'accessor',
                member.name,
                memberName,
              )
            )
              continue;
            accessors.push(member);
            continue;
          }
          if (ts.isClassStaticBlockDeclaration(member)) {
            diagnostics.push(
              classDiag(
                sourceFile,
                member,
                `A static block runs when the class is defined, and a shader has no such moment. ` +
                  `Give each static field its value where it is declared.`,
              ),
            );
            continue;
          }
          if (ts.isIndexSignatureDeclaration(member)) {
            diagnostics.push(
              classDiag(
                sourceFile,
                member,
                `An index signature has no layout; a struct is exactly the fields written here.`,
              ),
            );
            continue;
          }
          if (!ts.isPropertyDeclaration(member)) continue;
          const memberName = writtenMemberName(member.name);
          if (memberName === undefined) {
            diagnostics.push(memberNameDiag(sourceFile, member, structName));
            continue;
          }
          if (holdsFunction(member)) {
            const fn = member.initializer as ts.ArrowFunction | ts.FunctionExpression;
            const why = functionFieldRefusal(member, fn, structName, memberName);
            if (why !== undefined) {
              diagnostics.push(classDiag(sourceFile, why.at, why.message));
              withheldFunctions.add(emittedMemberName(memberName));
              continue;
            }
            const twice = twoBodies(ownerOf(member), memberName);
            const shownAs = shownMember(member, memberName);
            if (!claimFunction(emittedMemberName(memberName), shownAs, member.name, twice))
              continue;
            if (!claimKind(memberName, 'method', member.name, memberName)) continue;
            methods.push(methodOfField(member, fn));
            continue;
          }
          if (isStaticMember(member)) {
            if (!claimKind(`static ${memberName}`, 'field', member.name, memberName)) continue;
            const emitted = emittedMemberName(memberName);
            const prior = staticFieldNames.get(emitted);
            if (prior !== undefined && prior !== memberName) {
              diagnostics.push(
                classDiag(
                  sourceFile,
                  member.name,
                  `"${structName}.${prior}" and "${structName}.${memberName}" would both be the ` +
                    `module constant "${structName}_${emitted}": a private name is emitted ` +
                    `without its "#". Rename one of them.`,
                ),
              );
              continue;
            }
            staticFieldNames.set(emitted, memberName);
            staticFields++;
            continue;
          }
          let unknownAttribute = false;
          for (const d of attributeDecoratorsOf(member)) {
            if (checkAttributeName(diagnostics, sourceFile, d, 'a struct field'))
              unknownAttribute = true;
            const text = d.getText(sourceFile);
            if (/@align/.test(text)) {
              diagnostics.push(diag(sourceFile, d, `@align on a field is not applied.`));
            }
          }
          const projected =
            member.type !== undefined &&
            member.initializer !== undefined &&
            isIntegerLiteralTree(member.initializer) &&
            hasNoWrittenType(member, sourceFile);
          const mapped =
            member.type && !projected
              ? (mapTsTypeToShaderType(member.type, sourceFile, diagnostics) ??
                (writesRefusedType(member.type, sourceFile) ||
                isUntypedBuiltin(member.type, sourceFile)
                  ? undefined
                  : structT(writtenText(member.type))))
              : member.initializer !== undefined
                ? (inferredFieldType(
                    member,
                    structName,
                    emittedMemberName(memberName),
                    sourceFile,
                    diagnostics,
                  ) ?? initializerType(member.initializer, sourceFile))
                : undefined;
          const type = optionalFieldType(
            mapped,
            member.questionToken,
            memberName,
            shownName,
            sourceFile,
            diagnostics,
          );
          if (type !== undefined && member.questionToken !== undefined) {
            markOmittableField(sourceFile, structName, emittedMemberName(memberName));
          }
          if (!type) {
            withheld.add(emittedMemberName(memberName));
            if (member.type === undefined && mapped === undefined) {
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
            continue;
          }
          if (!claimField(memberName, member.name)) continue;
          if (!claimKind(memberName, 'field', member.name, memberName)) continue;
          if (isPrivateName(memberName)) {
            privateFields.set(emittedMemberName(memberName), {
              written: memberName,
              owner: member.parent,
            });
          }
          if (isReadonlyMember(member))
            readonlyFields.set(emittedMemberName(memberName), member.parent);
          const access = keywordAccessOf(member);
          if (access !== undefined) {
            restrictedFields.set(emittedMemberName(memberName), { access, owner: member.parent });
          }
          const field: StructField = { name: emittedMemberName(memberName), type };
          setEntryAttributes(field, member, type, sourceFile, diagnostics, unknownAttribute);
          fields.push(field);
          if (member.initializer !== undefined) {
            fieldInits.push({ name: field.name, type: field.type, init: member.initializer });
          }
          recordDeclaration(symbols, sourceFile, member.name, {
            name: field.name,
            kind: 'field',
            type: field.type,
            struct: structName,
          });
        }
        const members: ClassMembers | undefined =
          methods.length > 0 || accessors.length > 0 || ctor !== undefined || fieldInits.length > 0
            ? { node: stmt, methods, accessors, ctor, fieldInits, paramProps }
            : undefined;
        const isNamespace =
          fields.length === 0 &&
          staticFunctions + staticFields > 0 &&
          [...methods, ...accessors].every(isStaticMember) &&
          ctor === undefined
            ? (true as const)
            : undefined;
        add(
          structName,
          declared,
          fields,
          'class',
          before + sentences,
          members,
          isNamespace,
          bases,
          isAbstract,
          instance.binding,
          {
            node: stmt,
            privateFields,
            withheld,
            withheldFunctions,
            readonlyFields,
            restrictedFields,
            ...(instance.binding !== undefined ? { staticHolder: written } : {}),
          },
        );
        refusedFunctions.set(structName, refused);
        if (instance === cases[0] && genericParams.has(written) && staticFunctions > 0) {
          add(
            written,
            declared,
            [],
            'class',
            diagnostics.length,
            members && {
              node: members.node,
              methods: members.methods.filter(isStaticMember),
              accessors: members.accessors.filter(isStaticMember),
              ctor: undefined,
              fieldInits: [],
              paramProps: [],
            },
            true,
            [],
            undefined,
            undefined,
            {
              node: stmt,
              privateFields: new Map(),
              withheld: new Set(),
              withheldFunctions: new Set(),
              readonlyFields: new Map(),
              restrictedFields: new Map(),
            },
          );
          refusedFunctions.set(written, refused);
        }
      } finally {
        unbind();
      }
    }
  }
  const inherited = applyInheritance(
    out.map((s): CollectedStruct => {
      const more = refusedFunctions.get(s.decl.name);
      if (more === undefined || more.size === 0) return s;
      return { ...s, withheld: new Set([...(s.withheld ?? []), ...more]) };
    }),
    sourceFile,
    nodeOf,
    diagnostics,
  );
  for (const s of inherited) {
    checkLocationSlots(
      diagnostics,
      sourceFile,
      nodeOf.get(s.decl.name),
      s.decl.name,
      s.decl.fields,
    );
  }
  checkOverrideKinds(sourceFile, diagnostics);
  return refuseStructCycles(
    withUnimplementedAbstracts(promoteClassValues(inherited, sourceFile), sourceFile, diagnostics),
    candidates,
    reachable,
    nodeOf,
    sourceFile,
    diagnostics,
  );
}

function candidateOf(stmt: ts.Statement): Candidate | undefined {
  if (ts.isInterfaceDeclaration(stmt)) {
    return {
      name: stmt.name.text,
      nameNode: stmt.name,
      members: stmt.members,
      spelling: 'interface',
      generic: (stmt.typeParameters?.length ?? 0) > 0,
      heritage: stmt.heritageClauses,
    };
  }
  if (ts.isTypeAliasDeclaration(stmt) && ts.isTypeLiteralNode(stmt.type)) {
    return {
      name: stmt.name.text,
      nameNode: stmt.name,
      members: stmt.type.members,
      spelling: 'type',
      generic: (stmt.typeParameters?.length ?? 0) > 0,
      heritage: undefined,
    };
  }
  return undefined;
}

function duplicateStructMessage(name: string): string {
  return (
    `Struct "${authorTypeText(structT(name))}" is declared more than once. A class, an ` +
    `interface and a type alias are three spellings of one struct, not declarations that ` +
    `merge — TypeScript would merge two interfaces, and the merged layout would disagree ` +
    `with this one at every use site.`
  );
}

function reportUnusedDuplicates(
  sourceFile: ts.SourceFile,
  reachable: ReadonlySet<string>,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const byName = new Map<string, { nameNode: ts.Identifier; candidate: boolean }[]>();
  for (const stmt of sourceFile.statements) {
    const candidate = candidateOf(stmt);
    const decl = candidate
      ? { name: candidate.name, nameNode: candidate.nameNode, candidate: true }
      : ts.isClassDeclaration(stmt) && stmt.name
        ? { name: stmt.name.text, nameNode: stmt.name, candidate: false }
        : undefined;
    if (!decl || reachable.has(decl.name)) continue;
    byName.set(decl.name, [...(byName.get(decl.name) ?? []), decl]);
  }
  for (const [name, decls] of byName) {
    if (decls.length < 2 || !decls.some((d) => d.candidate)) continue;
    for (const d of decls.slice(1)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          d.nameNode,
          duplicateStructMessage(name),
          TS_CODES.DUPLICATE_SYMBOL,
        ),
      );
    }
  }
}

export function noteRefusedGenerics(sourceFile: ts.SourceFile): void {
  refuseGenericsOf(sourceFile, collectCandidates(sourceFile));
}

function refuseGenericsOf(
  sourceFile: ts.SourceFile,
  candidates: ReadonlyMap<string, Candidate>,
): ReadonlySet<string> {
  const reached = reachableCandidates(sourceFile, candidates, aliasTargetsOf(sourceFile));
  const names = new Set(
    [...candidates.values()].filter((c) => c.generic && reached.has(c.name)).map((c) => c.name),
  );
  setRefusedGenerics(sourceFile, names);
  return names;
}

function genericCandidateMessage(candidate: Candidate): string {
  const declaration = candidate.nameNode.parent as
    ts.InterfaceDeclaration | ts.TypeAliasDeclaration;
  const params = (declaration.typeParameters ?? []).map((p) => p.getText()).join(', ');
  const fields = candidate.members
    .filter(ts.isPropertySignature)
    .map((m) =>
      m.type === undefined ? m.name.getText() : `${m.name.getText()}: ${m.type.getText()}`,
    );
  const body =
    fields.length === 0
      ? '…'
      : fields.length > 3
        ? `${fields.slice(0, 2).join('; ')}; …`
        : fields.join('; ');
  const what = candidate.spelling === 'interface' ? 'a generic interface' : 'a generic type alias';
  return (
    `"${candidate.name}" is ${what}; a generic struct is written as a class, ` +
    `class ${candidate.name}<${params}> { ${body} } (surface §32).`
  );
}

function collectCandidates(sourceFile: ts.SourceFile): Map<string, Candidate> {
  const out = new Map<string, Candidate>();
  for (const stmt of sourceFile.statements) {
    const candidate = candidateOf(stmt);
    if (candidate && !out.has(candidate.name)) out.set(candidate.name, candidate);
  }
  return out;
}

function classStructs(
  sourceFile: ts.SourceFile,
  genericParams: ReadonlyMap<string, unknown>,
  instances: ReadonlyMap<string, readonly StructInstance[]>,
): StructOrigin[] {
  const out: StructOrigin[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    if (!ts.isClassDeclaration(stmt) || !stmt.name) return;
    const written = prefix === '' ? stmt.name.text : namespaceMemberName(prefix, stmt.name.text);
    const cases: readonly StructInstance[] = genericParams.has(written)
      ? (instances.get(written) ?? [])
      : [{ name: written, binding: undefined }];
    for (const c of cases) {
      out.push({
        decl: { name: c.name },
        classNode: stmt,
        ...(c.binding !== undefined ? { binding: c.binding } : {}),
      });
    }
  });
  return out;
}

function functionFieldRefusal(
  member: ts.PropertyDeclaration,
  fn: ts.ArrowFunction | ts.FunctionExpression,
  structName: string,
  memberName: string,
): { at: ts.Node; message: string } | undefined {
  const shown = `${structName}.${memberName}`;
  if (isStaticMember(member)) {
    return {
      at: member,
      message:
        `A static field holding a function is a static method: write ` +
        `"static ${memberName}(...) { ... }".`,
    };
  }
  if ((fn.typeParameters?.length ?? 0) > 0) {
    return {
      at: fn,
      message:
        `"${shown}" takes type parameters, and a method does not; write it as a generic ` +
        `function of the module.`,
    };
  }
  return undefined;
}

function noteTypeUses(
  said: readonly TsCompilerDiagnostic[],
  stmt: ts.Statement,
  name: string,
  sourceFile: ts.SourceFile,
): void {
  const uses: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (node === stmt) return;
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      node.typeName.text === name
    )
      uses.push(node);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  for (const d of said) for (const use of [...uses].reverse()) noteUse(d, use, sourceFile);
}

function exportsDeclaration(sourceFile: ts.SourceFile, stmt: ts.Statement, name: string): boolean {
  if (
    (ts.getModifiers(stmt as ts.HasModifiers) ?? []).some(
      (m) => m.kind === ts.SyntaxKind.ExportKeyword,
    )
  )
    return true;
  return sourceFile.statements.some(
    (st) =>
      ts.isExportDeclaration(st) &&
      st.moduleSpecifier === undefined &&
      st.exportClause !== undefined &&
      ts.isNamedExports(st.exportClause) &&
      st.exportClause.elements.some((el) => (el.propertyName ?? el.name).text === name),
  );
}

function checkUnusedExportedIo(
  candidate: Candidate,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if ((candidate.heritage?.length ?? 0) > 0) return;
  const said: TsCompilerDiagnostic[] = [];
  const fields = signatureFields(candidate.members, candidate.name, sourceFile, said);
  if (
    fields.length !== candidate.members.length ||
    said.some(
      (d) => !d.message.startsWith(INTERPOLATE_PLACE) && !d.message.startsWith(INVARIANT_PLACE),
    )
  )
    return;
  checkLocationSlots(said, sourceFile, candidate.nameNode, candidate.name, fields);
  diagnostics.push(...said);
}
