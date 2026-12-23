import { NodeFlags } from 'typescript/ast';
import type {
  Identifier,
  SourceFile,
  VariableDeclaration,
  TypeReferenceNode,
} from 'typescript/ast';
import type { ExternVarDecl } from '../../../core/ir/nodes.js';
import { unspellable } from '../../../core/reserved-words.js';
import { hostSpelling } from '../../../core/host-spelling.js';
import { TS_CODES, type TsCode } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { writtenName } from '../written-context.js';
import { hostType } from './types.js';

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
      `"${name}" is a global the host supplies, and it is declared const: write ` +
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
  const type = hostType(args[0]!, { global: name, sourceFile, diagnostics }, id);
  return type === undefined ? undefined : { name: id.text, type };
}
