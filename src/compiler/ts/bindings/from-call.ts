import type { CallExpression, SourceFile } from 'typescript/ast';
import {
  isIdentifier,
  isNumericLiteral,
  isObjectLiteralExpression,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { BindingDecl } from '../../../core/ir/nodes.js';
import { structT } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText, recordCallFormBinding, recordRecoveredBinding } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { refuseOptionalAt, type StructLookup } from '../optional.js';
import { mapTsTypeToShaderType, writesRefusedType } from '../type-map.js';
import { accessOptionGoneText, callArgsText, parseOptions } from './call-options.js';
import { diag } from './diag.js';
import { refuseJaggedArray } from './jagged-array.js';
import { readStorageAccess, type StorageBufferAccess } from './storage-access-mode.js';

export function fromCall(
  name: string,
  call: CallExpression,
  isConst: boolean,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  nextBindingIn: (group: number) => number,
  structsHere: StructLookup,
): BindingDecl | undefined {
  const kind = isIdentifier(call.expression) ? call.expression.text : '';
  const typeArg = call.typeArguments?.[0];
  if (!typeArg) {
    diagnostics.push(diag(sourceFile, call, `${kind}<T>() needs a type argument.`));
    return undefined;
  }
  const beforeType = diagnostics.length;
  const type =
    mapTsTypeToShaderType(typeArg, sourceFile, diagnostics) ??
    (isTypeReferenceNode(typeArg) &&
    isIdentifier(typeArg.typeName) &&
    !writesRefusedType(typeArg, sourceFile)
      ? structT(typeArg.typeName.text)
      : undefined);
  if (diagnostics.slice(beforeType).some((d) => d.category === 'error')) {
    recordRecoveredBinding(sourceFile, name);
  }
  if (
    refuseOptionalAt(
      type,
      typeArg,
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
  if (refuseJaggedArray(type, typeArg, sourceFile, diagnostics, structsHere)) {
    recordRecoveredBinding(sourceFile, name);
    return undefined;
  }
  if (!type) return undefined;
  if (!isConst) {
    diagnostics.push(
      diag(
        sourceFile,
        call,
        `"${name}" is a ${kind} binding, and a binding is declared const: write ` +
          `"const ${name} = ${
            kind === 'storage'
              ? `storage<${typeArg.getText(sourceFile)}, "read_write">`
              : `uniform<${typeArg.getText(sourceFile)}>`
          }()". ` +
          (kind === 'storage'
            ? `A storage binding's access mode is its second type argument, not the ` +
              `declaration keyword.`
            : `A uniform buffer is read-only, so there is no writable form of it to ask for.`),
      ),
    );
    return undefined;
  }
  let group = 0;
  let binding: number | undefined;
  let access: StorageBufferAccess | undefined;
  if (kind === 'storage') {
    access = readStorageAccess(call.typeArguments?.[1], sourceFile, diagnostics, name);
  } else if (call.typeArguments?.[1] !== undefined) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        call.typeArguments[1],
        `uniform<T>() takes one type argument. A uniform buffer is read-only, so it has no ` +
          `access mode to write.`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
  }
  let keptOptions: string | undefined;
  const arg0 = call.arguments[0];
  if (arg0 && isNumericLiteral(arg0)) {
    binding = Number(arg0.text);
    if (call.arguments[1] && isNumericLiteral(call.arguments[1])) {
      group = binding;
      binding = Number(call.arguments[1].text);
    }
  } else if (arg0 && isObjectLiteralExpression(arg0)) {
    const opt = parseOptions(arg0);
    if (opt.group !== undefined) group = opt.group;
    if (opt.binding !== undefined) binding = opt.binding;
    keptOptions = arg0.properties
      .filter((prop) => prop !== opt.access)
      .map((prop) => prop.getText(sourceFile))
      .join(', ');
    if (opt.access !== undefined) {
      const text = accessOptionGoneText(
        kind,
        name,
        typeArg.getText(sourceFile),
        keptOptions,
        opt.accessWord,
      );
      diagnostics.push(diag(sourceFile, opt.access, text));
    }
  }
  recordCallFormBinding(sourceFile, name, callArgsText(call, sourceFile, keptOptions));
  return {
    group,
    binding: binding ?? nextBindingIn(group),
    name,
    space: kind === 'storage' ? 'storage' : 'uniform',
    access,
    type,
  };
}
