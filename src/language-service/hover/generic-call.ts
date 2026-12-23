import type { CallExpression, SignatureDeclaration, SourceFile } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import { TypeFlags, type Symbol, type Type } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ShaderType } from '../../core/ir/types.js';
import type { ProgramView } from '../session/program-view.js';
import { isAmbientDeclaration } from './ambient-declarations.js';
import { resolvedDeclaration, spelledType } from './call-line.js';
import { callTypesAt } from './call-types.js';
import { parameterText, type FormParameter } from './forms.js';
import { structNamesOf } from './program-index.js';
import { spellShaderType } from './spell-type.js';
import type { StructNames } from './types.js';

const LITERAL = TypeFlags.NumberLiteral | TypeFlags.BooleanLiteral;

export interface GenericCall {
  readonly parameters: readonly FormParameter[];
  readonly result: string;
  readonly literal: boolean;
}

export interface GenericCallContext {
  readonly view: ProgramView;
  readonly sourceFile: SourceFile;
  readonly analysis: CompileTsSourceResult;
  readonly uri: string;
  readonly tree: SourceFile;
}

export function genericCallAt(
  context: GenericCallContext,
  call: CallExpression,
): GenericCall | undefined {
  const { view, sourceFile, analysis, uri, tree } = context;
  const resolved = resolvedDeclaration(view, call);
  if (resolved === undefined) return undefined;
  const { signature, declaration } = resolved;
  if (signature.getTarget() === undefined || isAmbientDeclaration(declaration)) return undefined;
  const struct: StructNames = structNamesOf({ uri, analysis, tree }, sourceFile, view);
  const types = callTypesAt(analysis, sourceFile, call);
  const inferred = (type: Type): string =>
    spelledType(view, view.checker.getBaseTypeOfLiteralType(type), call);
  const spell = (lowered: ShaderType | undefined, symbol: Symbol | undefined): string => {
    if (lowered !== undefined) return spellShaderType(lowered, struct);
    return symbol === undefined
      ? 'unknown'
      : inferred(view.checker.getTypeOfSymbolAtLocation(symbol, call));
  };
  const { parameters: written, type: writtenResult } = declaration as SignatureDeclaration;
  const symbols = signature.getParameters();
  const parameters = written.map((p, i): FormParameter => {
    const rest = p.dotDotDotToken !== undefined;
    const unwritten = i >= call.arguments.length ? p.type?.getText() : undefined;
    return {
      name: p.name.getText(),
      type: unwritten ?? spell(rest ? undefined : types.args[i], symbols[i]),
      rest,
      optional: p.questionToken !== undefined || p.initializer !== undefined,
    };
  });
  const result =
    types.result !== undefined
      ? spellShaderType(types.result, struct)
      : call.arguments.length === 0 && written.length > 0 && writtenResult !== undefined
        ? writtenResult.getText()
        : inferred(signature.getReturnType());
  const literal = [
    ...symbols.map((symbol) => view.checker.getTypeOfSymbolAtLocation(symbol, call)),
    signature.getReturnType(),
    ...signature.getTypeArguments(),
  ].some((type) => (type.flags & LITERAL) !== 0);
  return { parameters, result, literal };
}

export const genericSignature = (name: string, call: GenericCall): string =>
  `${name}(${call.parameters.map(parameterText).join(', ')}): ${call.result}`;

export function genericHoverLine(
  context: GenericCallContext,
  call: CallExpression,
  name: string,
  display: string,
): string | undefined {
  if (!isCallExpression(call)) return undefined;
  const found = genericCallAt(context, call);
  if (found === undefined || !found.literal) return undefined;
  const parameters = found.parameters.map(parameterText).join(', ');
  if (display.startsWith(`const ${name}: `)) {
    return `const ${name}: (${parameters}) => ${found.result}`;
  }
  const head = new RegExp(`^.*?(?<![\\w$])${name}(?=[<(])`).exec(display)?.[0];
  const trailer = /\n[\s\S]*$/.exec(display)?.[0] ?? '';
  return head === undefined ? undefined : `${head}(${parameters}): ${found.result}${trailer}`;
}
