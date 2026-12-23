import type {
  ArrowFunction,
  Expression,
  FunctionExpression,
  Node,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import { isParenthesizedExpression, isSatisfiesExpression } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { functionValueSignature } from '../../function-values/registry.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { argumentSignature } from '../function-args.js';
import { functionTypeOf } from '../function-types.js';
import { recordCalledShape, recordOmittable, recordParameters } from '../param-defaults.js';

export function writtenUnder(init: Expression): Expression {
  let at = init;
  while (isParenthesizedExpression(at) || isSatisfiesExpression(at)) at = at.expression;
  return at;
}

function satisfiedType(init: Expression | undefined): TypeNode | undefined {
  let at: Node | undefined = init;
  while (at !== undefined && (isParenthesizedExpression(at) || isSatisfiesExpression(at))) {
    if (isSatisfiesExpression(at) && functionTypeOf(at.type) !== undefined) return at.type;
    at = at.expression;
  }
  return undefined;
}

export function contractTypeOf(decl: VariableDeclaration): TypeNode | undefined {
  return decl.type ?? satisfiedType(decl.initializer);
}

export interface TypedSignature {
  readonly params: FuncDecl['params'];
  readonly ret: FuncDecl['ret'];
  readonly apply: (stub: FuncDecl) => void;
}

export function typedSignature(
  decl: VariableDeclaration,
  node: ArrowFunction | FunctionExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): TypedSignature | undefined {
  const written = contractTypeOf(decl)!;
  const type = mapTsTypeToShaderType(written, sourceFile, diagnostics);
  const signature = functionValueSignature(type);
  if (signature === undefined) return undefined;
  const annotated = decl.type !== undefined;
  const params = annotated ? signature.params : signature.params.slice(0, node.parameters.length);
  const typed = argumentSignature(
    node,
    { ...signature, params, text: authorTypeText(type!) },
    sourceFile,
    diagnostics,
  );
  if (typed === undefined) return undefined;
  return {
    params: typed.params,
    ret: typed.ret!,
    apply: (stub) => {
      recordParameters(stub, typed.written);
      if (signature.omittable?.some(Boolean)) recordOmittable(stub, signature.omittable);
      if (signature.rest !== undefined) recordCalledShape(stub, signature);
    },
  };
}
