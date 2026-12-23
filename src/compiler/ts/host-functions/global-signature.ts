import { NodeFlags } from 'typescript/ast';
import type {
  Identifier,
  SourceFile,
  VariableDeclaration,
  TypeReferenceNode,
  TypeNode,
} from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import { attributeArgumentsOf } from '../attribute-types.js';
import { authorTypeText } from '../context.js';
import { fileDeclaresType, mapTsTypeToShaderType } from '../type-map.js';
import type { ExternVarDecl } from '../../../core/ir/nodes.js';
import { unspellable } from '../../../core/reserved-words.js';
import { hostSpelling } from '../../../core/host-spelling.js';
import { TS_CODES, type TsCode } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { writtenName } from '../written-context.js';
import { hostType } from './types.js';
import { refusedTypesOf } from '../type-map/refused-types.js';

const WRAPPERS: ReadonlySet<string> = new Set([
  'uniform',
  'storage',
  'location',
  'builtin',
  'override',
  'workgroup',
]);

function wrappedType(node: TypeNode, name: string, sourceFile: SourceFile): string | undefined {
  if (!isTypeReferenceNode(node) || !isIdentifier(node.typeName)) return undefined;
  const wrapper = node.typeName.text;
  if (!WRAPPERS.has(wrapper) || fileDeclaresType(node, wrapper, sourceFile)) return undefined;
  const inner =
    wrapper === 'builtin'
      ? undefined
      : (attributeArgumentsOf(node).value ?? node.typeArguments?.[0]);
  const mapped = inner === undefined ? mapTsTypeToShaderType(node, sourceFile, []) : undefined;
  const plain = inner?.getText(sourceFile) ?? (mapped && authorTypeText(mapped));
  return (
    `Host global "${name}" is written ${node.getText(sourceFile)}, and extern<T> takes the ` +
    `type alone: write "declare const ${name}: extern<${plain ?? 'T'}>".`
  );
}

export function globalSignature(
  node: VariableDeclaration,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ExternVarDecl | undefined {
  const id = node.name as Identifier;
  const name = writtenName(id);
  const written = node.type as TypeReferenceNode;
  const refuse = (
    at: Parameters<typeof pushDiag>[2],
    text: string,
    code: TsCode = TS_CODES.UNKNOWN_TYPE,
  ) => void pushDiag(diagnostics, sourceFile, at, text, code);
  if ((node.parent.flags & NodeFlags.Const) === 0) {
    if ((node.parent.flags & NodeFlags.Let) === 0) return undefined;
    return refuse(
      written,
      `"${name}" is a global the host supplies, and it must be declared const: write ` +
        `"declare const ${name}: ${written.getText(sourceFile)}".`,
      TS_CODES.UNSUPPORTED,
    );
  }
  if (unspellable('wgsl', hostSpelling({ name }, 'wgsl')))
    return refuse(
      id,
      `"${name}" is supplied by the host, and WGSL cannot spell this name, also with "_" after ` +
        `it: give the global another name in the host's text and here.`,
      TS_CODES.UNSUPPORTED,
    );
  if (refusedTypesOf(sourceFile)?.has('extern') === true) return undefined;
  if (fileDeclaresType(written, 'extern', sourceFile))
    return refuse(
      written,
      `"${name}" is declared "${written.getText(sourceFile)}", and this file declares its own ` +
        `"extern", which hides the language's: rename the file's "extern".`,
      TS_CODES.DUPLICATE_SYMBOL,
    );
  if (node.initializer !== undefined)
    return refuse(
      node.initializer,
      `"${name}" is a global the host supplies, so it takes no value here: remove the ` +
        `initializer.`,
      TS_CODES.UNSUPPORTED,
    );
  const args = written.typeArguments;
  if (args === undefined || args.length !== 1) {
    return refuse(
      written,
      args === undefined || args.length === 0
        ? 'extern<T> needs a type argument.'
        : 'extern<T> takes one type argument.',
    );
  }
  const wrapped = wrappedType(args[0]!, name, sourceFile);
  if (wrapped !== undefined) return refuse(args[0]!, wrapped);
  const type = hostType(args[0]!, { global: name, sourceFile, diagnostics }, id);
  return type === undefined ? undefined : { name: id.text, type };
}
