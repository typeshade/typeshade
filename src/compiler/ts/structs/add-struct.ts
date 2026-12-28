import type { ClassDeclaration, ClassExpression, ClassLikeDeclaration, Node } from 'typescript/ast';
import type { StructField } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { structT } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText } from '../context.js';
import { makeDiagnostic } from '../diagnostic.js';
import { refuseTypeName } from '../type-map.js';
import type {
  ClassMembers,
  ContractMethod,
  PrivateField,
  ReadonlyOwner,
  RestrictedField,
  StructSpelling,
} from '../struct-model.js';
import type { CollectionState } from './collection-state.js';
import { diag } from './diagnostics.js';

export type ClassOrigin = {
  node: ClassDeclaration;
  mixins?: readonly ClassExpression[];
  privateFields: ReadonlyMap<string, PrivateField>;
  withheld: ReadonlySet<string>;
  withheldFunctions: ReadonlySet<string>;
  readonlyFields: ReadonlyMap<string, ClassLikeDeclaration>;
  restrictedFields: ReadonlyMap<string, RestrictedField>;
  staticHolder?: string;
};

export type StructToAdd = {
  name: string;
  node: Node;
  fields: StructField[];
  spelling: StructSpelling;
  before: number;
  members?: ClassMembers | undefined;
  isNamespace?: true | undefined;
  bases?: readonly string[] | undefined;
  isAbstract?: true | undefined;
  binding?: ReadonlyMap<string, ShaderType> | undefined;
  klass?: ClassOrigin | undefined;
  withheld?: ReadonlySet<string> | undefined;
  contract?: readonly ContractMethod[] | undefined;
  readonlyFields?: ReadonlyMap<string, ReadonlyOwner> | undefined;
};

export function duplicateStructMessage(name: string): string {
  return (
    `Struct "${authorTypeText(structT(name))}" is declared more than once. A class, an ` +
    `interface and a type alias are three spellings of one struct, not declarations that ` +
    `merge — TypeScript would merge two interfaces, and the merged layout would disagree ` +
    `with this one at every use site.`
  );
}

function classFields(klass: ClassOrigin) {
  return {
    classNode: klass.node,
    ...(klass.mixins?.length ? { mixins: klass.mixins } : {}),
    ...(klass.staticHolder !== undefined ? { staticHolder: klass.staticHolder } : {}),
    ...(klass.privateFields.size > 0 ? { privateFields: klass.privateFields } : {}),
    ...(klass.withheld.size > 0 ? { withheld: klass.withheld } : {}),
    ...(klass.withheldFunctions.size > 0 ? { withheldFunctions: klass.withheldFunctions } : {}),
    ...(klass.readonlyFields.size > 0 ? { readonlyFields: klass.readonlyFields } : {}),
    ...(klass.restrictedFields.size > 0 ? { restrictedFields: klass.restrictedFields } : {}),
  };
}

export function addStruct(state: CollectionState, spec: StructToAdd): void {
  const { sourceFile, diagnostics, declared, out, nodeOf } = state;
  const { name, node, fields, spelling, before, members, isNamespace, binding, klass } = spec;
  const bases = spec.bases ?? [];
  const withheld = spec.withheld ?? klass?.withheld ?? new Set<string>();
  const own = spec.readonlyFields?.size ? { readonlyFields: spec.readonlyFields } : {};
  const fromClass =
    klass === undefined
      ? { ...(withheld.size > 0 ? { withheld } : {}), ...own }
      : classFields(klass);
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
  const contract =
    spec.contract !== undefined && spec.contract.length > 0 ? spec.contract : undefined;
  if (
    fields.length === 0 &&
    bases.length === 0 &&
    contract === undefined &&
    (spelling !== 'class' || withheld.size > 0)
  ) {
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
    ...(spec.isAbstract ? { abstract: spec.isAbstract } : {}),
    ...(contract !== undefined ? { contract } : {}),
    ...(binding !== undefined ? { binding } : {}),
    ...fromClass,
  });
}
