import type { FunctionDeclaration, ParameterDeclaration, SourceFile } from 'typescript/ast';
import { patternText, suggestedName } from '../lower/function-signature/pattern-parameter.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { isIdentifier } from 'typescript/ast/is';
import type { ExternFnDecl } from '../../../core/ir/nodes.js';
import { unspellable } from '../../../core/reserved-words.js';
import { hostSpelling } from '../../../core/host-spelling.js';
import { attributesOf } from '../attribute-types.js';
import { checkAttributeName } from '../builtin-check.js';
import { TS_CODES, type TsCode } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { MAT_CTOR, VEC_CTOR } from '../lower/constructors.js';
import { writtenName } from '../written-context.js';
import { hostType } from './types.js';
import { pureMark } from './pure-mark.js';

const REFUSED_NAMES: ReadonlySet<string> = new Set([
  'array',
  'f32',
  'i32',
  'u32',
  ...Object.keys(VEC_CTOR),
  ...Object.keys(MAT_CTOR),
]);

function insteadOfPattern(p: ParameterDeclaration, sourceFile: SourceFile): string {
  const type = p.type === undefined ? undefined : mapTsTypeToShaderType(p.type, sourceFile, []);
  if (type?.kind === 'struct') return 'declare one parameter for each field, and pass the fields.';
  if (type?.kind === 'array')
    return 'declare one parameter for each element, and pass the elements.';
  const name = suggestedName(p, sourceFile);
  if (p.type === undefined) return `declare a plain parameter "${name}", and give it its type.`;
  return `declare one plain parameter, "${name}: ${p.type.getText(sourceFile)}".`;
}

export function hostSignature(
  node: FunctionDeclaration,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ExternFnDecl | undefined {
  const name = writtenName(node.name!);
  const refuse = (
    at: Parameters<typeof pushDiag>[2],
    text: string,
    code: TsCode = TS_CODES.FUNCTION_SHAPE,
  ) => void pushDiag(diagnostics, sourceFile, at, text, code);
  if (REFUSED_NAMES.has(name))
    return refuse(
      node.name!,
      `"${name}" is a value constructor, and a host function with the name of one is not ` +
        `supported yet (Rule 6.12): give the function another name in the host's text and here.`,
      TS_CODES.UNSUPPORTED,
    );
  const pure = pureMark(node, sourceFile, diagnostics);
  if (pure === undefined) return undefined;
  const wgsl = hostSpelling({ name }, 'wgsl');
  if (unspellable('wgsl', wgsl))
    return refuse(
      node.name!,
      `"${name}" is supplied by the host, and WGSL cannot spell this name, also with "_" after ` +
        `it: give the function another name in the host's text and here.`,
      TS_CODES.UNSUPPORTED,
    );
  if (node.typeParameters !== undefined)
    return refuse(
      node.typeParameters[0]!,
      `Host function "${name}" has a type parameter, which is not supported yet: declare its ` +
        `types.`,
    );
  const params: { name: string; type: ExternFnDecl['ret'] }[] = [];
  for (const p of node.parameters) {
    for (const d of attributesOf(p))
      checkAttributeName(
        diagnostics,
        sourceFile,
        d,
        'a parameter of a function that is not an entry',
      );
    if (!isIdentifier(p.name))
      return refuse(
        p,
        `Host function "${name}" has a destructured parameter, ` +
          `"${patternText(p.name, sourceFile)}", which is not supported yet: ` +
          insteadOfPattern(p, sourceFile),
      );
    const param = p.name.text;
    if (params.some((q) => q.name === param))
      return refuse(
        p.name,
        `Duplicate parameter "${param}" in this scope.`,
        TS_CODES.DUPLICATE_SYMBOL,
      );
    const shape =
      p.dotDotDotToken !== undefined
        ? 'a rest parameter'
        : p.questionToken !== undefined
          ? 'an optional parameter'
          : p.initializer !== undefined
            ? 'a default for'
            : undefined;
    if (shape !== undefined) {
      const instead =
        p.dotDotDotToken !== undefined
          ? 'declare one parameter for each value.'
          : `declare "${param}: T" and pass it at each call.`;
      return refuse(
        p,
        `Host function "${name}" has ${shape} "${param}", which is not supported yet: ${instead}`,
      );
    }
    if (p.type === undefined)
      return refuse(
        p,
        `Parameter "${param}" requires a TypeShade type annotation.`,
        TS_CODES.UNKNOWN_TYPE,
      );
    const type = hostType(p.type, { param, fn: name, sourceFile, diagnostics }, node.name!);
    if (type === undefined) return undefined;
    params.push({ name: param, type });
  }
  if (node.type === undefined)
    return refuse(
      node.name!,
      `Host function "${name}" needs a result type, since it has no body to give one: write ` +
        `"declare function ${name}(…): T".`,
    );
  const ret = hostType(node.type, { fn: name, sourceFile, diagnostics }, node.name!);
  if (ret === undefined) return undefined;
  if (pure && ret.kind === 'void')
    return refuse(
      node.type,
      `"@pure" says that "${name}" writes nothing, and a "void" function then does nothing: ` +
        `remove "@pure", or give "${name}" a result type.`,
      TS_CODES.ATTRIBUTE_NAME,
    );
  const decl = { kind: 'function' as const, name: node.name!.text, params, ret };
  return pure ? { ...decl, pure } : decl;
}
