import { SyntaxKind } from 'typescript/ast';
import type { ClassDeclaration, ClassExpression, Identifier } from 'typescript/ast';
import { isDecorator } from 'typescript/ast/is';
import { structT } from '../../../core/ir/types.js';
import { checkAttributeName } from '../builtin-check.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { authorTypeText } from '../context.js';
import type { StructInstance } from '../generic-structs.js';
import { pushTypeArguments } from '../generics.js';
import { mixedMembers } from '../mixins.js';
import type { ClassMembers } from '../struct-model.js';
import { recordDeclaration } from '../symbols.js';
import { addStruct } from './add-struct.js';
import { ClassBuild } from './class-build.js';
import { collectMember } from './class-member-loop.js';
import { checkClassMemberShapes } from './class-member-check.js';
import type { CollectionState } from './collection-state.js';
import { diag } from './diagnostics.js';
import { basesOf } from './inheritance.js';
import { initializersInOrder } from './masked-initializers.js';

function refuseClassDecorators(state: CollectionState, stmt: ClassDeclaration): void {
  const { sourceFile, diagnostics } = state;
  for (const d of stmt.modifiers ?? []) {
    if (!isDecorator(d)) continue;
    checkAttributeName(diagnostics, sourceFile, d, 'a class');
    const text = d.getText(sourceFile);
    if (/@std140/.test(text) || /@align/.test(text)) {
      diagnostics.push(diag(sourceFile, d, `${text.split('(')[0]} on a class is not applied.`));
    }
    if (/@compute|@vertex|@fragment/.test(text)) {
      diagnostics.push(diag(sourceFile, d, `${text} does not belong on a data class.`));
    }
  }
}

function classMembersOf(
  stmt: ClassDeclaration,
  mixins: readonly ClassExpression[],
  build: ClassBuild,
  replaced: NonNullable<ClassMembers['replaced']>,
): ClassMembers | undefined {
  const { methods, accessors, ctor, paramProps } = build;
  const fieldInits = initializersInOrder(build, mixins);
  const isEmpty = [methods, accessors, fieldInits, replaced].every((l) => l.length === 0);
  return isEmpty && ctor === undefined
    ? undefined
    : {
        node: stmt,
        methods,
        accessors,
        ...(replaced.length > 0 ? { replaced } : {}),
        ctor,
        fieldInits,
        paramProps,
      };
}

function isNamespaceClass(build: ClassBuild): true | undefined {
  return build.fields.length === 0 &&
    build.staticFunctions + build.staticFields > 0 &&
    [...build.methods, ...build.accessors].every(isStaticMember) &&
    build.ctor === undefined
    ? (true as const)
    : undefined;
}

export function collectClassInstance(
  state: CollectionState,
  stmt: ClassDeclaration & { name: Identifier },
  written: string,
  instance: StructInstance,
  isFirstCase: boolean,
): void {
  const { sourceFile, diagnostics, symbols, genericParams, refusedFunctions } = state;
  const structName = instance.name;
  const shownName = authorTypeText(structT(structName));
  const unbind = pushTypeArguments(instance.binding);
  try {
    recordDeclaration(symbols, sourceFile, stmt.name, {
      name: structName,
      kind: 'struct',
      type: structT(structName),
    });
    refuseClassDecorators(state, stmt);
    const heritage = basesOf(structName, stmt.heritageClauses, sourceFile, diagnostics);
    if (heritage === undefined) return;
    for (const body of heritage.bodies) checkClassMemberShapes(state, body);
    const isAbstract =
      (stmt.modifiers?.some((m) => m.kind === SyntaxKind.AbstractKeyword) ?? false) || undefined;
    const before = diagnostics.length;
    const build = new ClassBuild(state, structName, shownName);
    const { kept, replaced } = mixedMembers(
      heritage.bodies,
      stmt.members,
      sourceFile,
      diagnostics,
      shownName,
    );
    for (const member of kept) collectMember(build, member);
    const members = classMembersOf(stmt, heritage.bodies, build, replaced);
    addStruct(state, {
      name: structName,
      node: stmt.name,
      fields: build.fields,
      spelling: 'class',
      before: before + build.sentences,
      members,
      isNamespace: isNamespaceClass(build),
      bases: heritage.bases,
      isAbstract,
      binding: instance.binding,
      klass: {
        node: stmt,
        mixins: heritage.bodies,
        privateFields: build.privateFields,
        withheld: build.withheld,
        withheldFunctions: build.withheldFunctions,
        readonlyFields: build.readonlyFields,
        restrictedFields: build.restrictedFields,
        ...(instance.binding !== undefined ? { staticHolder: written } : {}),
      },
    });
    refusedFunctions.set(structName, build.refused);
    if (isFirstCase && genericParams.has(written) && build.staticFunctions > 0) {
      addStruct(state, {
        name: written,
        node: stmt.name,
        fields: [],
        spelling: 'class',
        before: diagnostics.length,
        members: members && {
          node: members.node,
          methods: members.methods.filter(isStaticMember),
          accessors: members.accessors.filter(isStaticMember),
          ctor: undefined,
          fieldInits: [],
          paramProps: [],
        },
        isNamespace: true,
        bases: [],
        klass: {
          node: stmt,
          privateFields: new Map(),
          withheld: new Set(),
          withheldFunctions: new Set(),
          readonlyFields: new Map(),
          restrictedFields: new Map(),
        },
      });
      refusedFunctions.set(written, build.refused);
    }
  } finally {
    unbind();
  }
}
