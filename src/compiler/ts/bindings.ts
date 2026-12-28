// Implements: Rule 4.8, Rule 6.1, Rule 6.2 (docs/language-design.md; traced in reqs/).

import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  SourceFile,
  TypeNode,
  TypeOperatorNode,
} from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isTypeReferenceNode,
  isVariableStatement,
} from 'typescript/ast/is';
import type { BindingDecl, StructDecl } from '../../core/ir/nodes.js';
import { structT } from '../../core/ir/types.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { writtenName } from './written-context.js';
import { mapTsTypeToShaderType, HANDLE_TYPE_NAMES, writesRefusedType } from './type-map.js';
import { unspelledDeclareSentence } from './type-map/unspelled-types.js';
import { atomicWithin } from './lower/atomics.js';
import { inferredStorageAccess } from './storage-access.js';
import { recordDeclaration, type DeclaredSymbolSink } from './symbols.js';
import { authorTypeText, recordRecoveredBinding } from './context.js';
import { refuseOptionalAt, type StructLookup } from './optional.js';
import { isOverrideType } from './overrides.js';
import { isExternType } from './host-functions/global-declaration.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import { exportedByList } from './host-resource.js';
import { checkHostShareable } from './bindings/host-shareable.js';
import { readStorageAccess, type StorageBufferAccess } from './bindings/storage-access-mode.js';
import { unwrapGroup } from './bindings/group-type.js';
import { diag } from './bindings/diag.js';
import { OWN_NUMBERING, slotCounter, type SlotNumbering } from './bindings/numbering.js';
import { fromCall } from './bindings/from-call.js';
import { refuseJaggedArray } from './bindings/jagged-array.js';
import { refuseReservedFields } from './bindings/reserved-fields.js';

export { STORAGE_BUFFER_ACCESS, type StorageBufferAccess } from './bindings/storage-access-mode.js';

export function isResourceCall(expr: Expression): expr is CallExpression {
  return (
    isCallExpression(expr) &&
    isIdentifier(expr.expression) &&
    (expr.expression.text === 'uniform' || expr.expression.text === 'storage')
  );
}

export function collectBindings(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
  numbering: SlotNumbering = OWN_NUMBERING,
  structs: readonly StructDecl[] = [],
): BindingDecl[] {
  const out: BindingDecl[] = [];
  const byName = new Map(structs.map((s) => [s.name, s]));
  structsHere = (n) => byName.get(n);
  const counter = slotCounter(numbering);
  const { nextIn } = counter;
  const listed = exportedByList(sourceFile);
  const exported = new Map<BindingDecl, string>();
  for (const stmt of sourceFile.statements) {
    if (!isVariableStatement(stmt)) continue;
    counter.countReservedUpTo(stmt.getStart(sourceFile));
    const isConst = (stmt.declarationList.flags & NodeFlags.Const) !== 0;
    const isLet = (stmt.declarationList.flags & NodeFlags.Let) !== 0;
    if (!isConst && !isLet) continue;
    const declared = stmt.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false;
    const isExported = stmt.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword) ?? false;
    for (const decl of stmt.declarationList.declarations) {
      if (!isIdentifier(decl.name)) continue;
      if (decl.initializer && isResourceCall(decl.initializer)) {
        const b = fromCall(
          decl.name.text,
          decl.initializer,
          isConst,
          sourceFile,
          diagnostics,
          nextIn,
          structsHere,
        );
        if (b) {
          checkHostShareable(b, byName, sourceFile, decl, diagnostics);
          out.push(b);
          const as = isExported ? b.name : listed.get(b.name);
          if (as !== undefined) exported.set(b, as);
          recordDeclaration(symbols, sourceFile, decl.name, {
            name: b.name,
            kind: 'binding',
            type: b.type,
            mutable: b.access === 'read_write',
          });
          counter.take(decl, b.group, b.binding);
        }
        continue;
      }
      if (isOverrideType(decl.type) || isExternType(decl.type)) continue;
      if (decl.type?.kind === SyntaxKind.TypeOperator) {
        const op = decl.type as TypeOperatorNode;
        if (op.operator === SyntaxKind.UniqueKeyword) continue;
      }
      if (declared && decl.type) {
        const grouped = unwrapGroup(decl.name.text, decl.type, sourceFile, diagnostics);
        if (grouped === 'refused') continue;
        const type = grouped?.type ?? decl.type;
        if (grouped !== undefined && isOverrideType(type)) {
          diagnostics.push(
            makeDiagnostic(
              sourceFile,
              decl.type,
              'group<G, T> does not mark an override. An override has no bind group.',
              TS_CODES.UNKNOWN_TYPE,
            ),
          );
          continue;
        }
        if (isExternType(type)) {
          diagnostics.push(
            makeDiagnostic(
              sourceFile,
              decl.type,
              "group<G, T> does not mark a global of the host's text. It has no bind group: " +
                `write "declare const ${writtenName(decl.name)}: ${type.getText(sourceFile)}".`,
              TS_CODES.UNKNOWN_TYPE,
            ),
          );
          recordRecoveredBinding(sourceFile, decl.name.text);
          continue;
        }
        const group = grouped?.group ?? 0;
        const b = fromType(
          decl.name.text,
          type,
          isConst,
          sourceFile,
          diagnostics,
          nextIn(group),
          group,
          grouped !== undefined,
        );
        if (b) {
          checkHostShareable(b, byName, sourceFile, decl.type, diagnostics);
          out.push(b);
          const as = isExported ? b.name : listed.get(b.name);
          if (as !== undefined) exported.set(b, as);
          recordDeclaration(symbols, sourceFile, decl.name, {
            name: b.name,
            kind: 'binding',
            type: b.type,
            mutable: b.access === 'read_write',
          });
          counter.take(decl, b.group, b.binding);
        }
      }
    }
  }
  const names = new Set<string>();
  const duplicates: BindingDecl[] = [];
  for (const b of out) {
    if (names.has(b.name)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          undefined,
          `Duplicate resource "${b.name}".`,
          TS_CODES.DUPLICATE_SYMBOL,
        ),
      );
      duplicates.push(b);
      continue;
    }
    names.add(b.name);
  }
  for (const b of duplicates) out.splice(out.indexOf(b), 1);
  const seen = new Map<string, string>();
  for (const b of out) {
    const key = `${b.group}:${b.binding}`;
    const prev = seen.get(key);
    if (prev) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          undefined,
          `@binding(${b.binding}) in group ${b.group} is used by "${prev}" and "${b.name}".`,
          TS_CODES.UNSUPPORTED,
        ),
      );
    } else seen.set(key, b.name);
  }
  refuseReservedFields(
    out.filter((b) => exported.has(b)).map((b) => [b, exported.get(b)!] as const),
    byName,
    sourceFile,
    diagnostics,
  );
  return out;
}

let structsHere: StructLookup = () => undefined;

function fromType(
  name: string,
  type: TypeNode,
  isConst: boolean,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  autoBinding: number,
  group: number,
  groupWritten: boolean,
): BindingDecl | undefined {
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) {
    diagnostics.push(
      diag(
        sourceFile,
        type,
        `declare "${name}" must be uniform<T>, storage<T>, a texture, a sampler, override<T> or extern<T>.`,
      ),
    );
    return undefined;
  }
  const kind = type.typeName.text;
  if (HANDLE_TYPE_NAMES.has(kind)) {
    const handle = mapTsTypeToShaderType(type, sourceFile, diagnostics);
    if (!handle) return undefined;
    if (!isConst) {
      diagnostics.push(
        diag(sourceFile, type, `"${name}" is a ${kind}; declare it const, not let.`),
      );
      return undefined;
    }
    return { group, binding: autoBinding, name, space: 'uniform', type: handle };
  }
  if (kind !== 'uniform' && kind !== 'storage') {
    diagnostics.push(
      diag(
        sourceFile,
        type,
        unspelledDeclareSentence(name, kind) ??
          `declare "${name}" must be uniform<T>, storage<T>, a texture, a sampler, override<T> or extern<T>.`,
      ),
    );
    return undefined;
  }
  const inner = type.typeArguments?.[0];
  if (!inner) {
    diagnostics.push(diag(sourceFile, type, `${kind}<T> needs a type argument.`));
    return undefined;
  }
  let access: StorageBufferAccess | undefined;
  if (kind === 'storage') {
    access =
      type.typeArguments?.[1] !== undefined
        ? readStorageAccess(type.typeArguments[1], sourceFile, diagnostics, name)
        : inferredStorageAccess(sourceFile, name);
  } else if (type.typeArguments?.[1] !== undefined) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        type.typeArguments[1],
        `uniform<T> takes one type argument. A uniform buffer is read-only, so it has no ` +
          `access mode to write.`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
  }
  if (!isConst) {
    const innerText = inner.getText(sourceFile);
    const written =
      kind === 'storage'
        ? `storage<${innerText}, "${access ?? 'read_write'}">`
        : `uniform<${innerText}>`;
    diagnostics.push(
      diag(
        sourceFile,
        type,
        `"${name}" is a ${kind} binding, and a binding is declared const: write ` +
          `"declare const ${name}: ${groupWritten ? `group<${group}, ${written}>` : written}". ` +
          (kind === 'storage'
            ? `A storage binding's access mode is its second type argument, not the ` +
              `declaration keyword.`
            : `A uniform buffer is read-only, so there is no writable form of it to ask for.`),
      ),
    );
  }
  const beforeType = diagnostics.length;
  const mapped =
    mapTsTypeToShaderType(inner, sourceFile, diagnostics) ??
    (isTypeReferenceNode(inner) &&
    isIdentifier(inner.typeName) &&
    !writesRefusedType(inner, sourceFile)
      ? structT(inner.typeName.text)
      : undefined);
  if (diagnostics.slice(beforeType).some((d) => d.category === 'error')) {
    recordRecoveredBinding(sourceFile, name);
  }
  if (!mapped) return undefined;
  if (
    refuseOptionalAt(
      mapped,
      inner,
      'a binding',
      sourceFile,
      diagnostics,
      authorTypeText,
      structsHere,
    )
  ) {
    recordRecoveredBinding(sourceFile, name);
    return undefined;
  }
  if (refuseJaggedArray(mapped, inner, sourceFile, diagnostics, structsHere)) {
    recordRecoveredBinding(sourceFile, name);
    return undefined;
  }
  const atomic = kind === 'uniform' ? atomicWithin(mapped) : undefined;
  if (atomic !== undefined) {
    diagnostics.push(
      diag(
        sourceFile,
        type,
        `"${name}" holds an atomic<${atomic.elem}>, which lives in storage memory only: ` +
          `write "declare const ${name}: storage<${inner.getText(sourceFile)}, ` +
          `\"read_write\">".`,
      ),
    );
    return undefined;
  }
  if (
    mapped.kind === 'sampler' ||
    mapped.kind === 'sampler-comparison' ||
    mapped.kind === 'texture' ||
    mapped.kind === 'storage-texture' ||
    mapped.kind === 'depth-texture'
  ) {
    const isSampler = mapped.kind === 'sampler' || mapped.kind === 'sampler-comparison';
    diagnostics.push(
      diag(
        sourceFile,
        type,
        `"${name}" is a ${isSampler ? 'sampler' : 'texture'}; it is declared ` +
          `bare, not inside ${kind}<...>: write "declare const ${name}: ${inner.getText(sourceFile)}".`,
      ),
    );
    return undefined;
  }
  return {
    group,
    binding: autoBinding,
    name,
    space: kind === 'storage' ? 'storage' : 'uniform',
    access,
    type: mapped,
  };
}
