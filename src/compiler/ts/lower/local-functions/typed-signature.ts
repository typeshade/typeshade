import type {
  ArrowFunction,
  Expression,
  FunctionExpression,
  Node,
  PropertyDeclaration,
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

export type ContractSite = VariableDeclaration | PropertyDeclaration;

export function contractTypeOf(decl: ContractSite): TypeNode | undefined {
  return decl.type ?? satisfiedType(decl.initializer);
}

export interface TypedSignature {
  readonly params: FuncDecl['params'];
  readonly ret: FuncDecl['ret'];
  readonly apply: (stub: FuncDecl) => void;
}

export function refusedContractSentence(
  name: string,
  contract: TypeNode,
  sourceFile: SourceFile,
): string | undefined {
  return functionTypeOf(contract) !== undefined
    ? undefined
    : `"${name}" holds a function, and "${contract.getText(sourceFile)}" is no function type: ` +
        `write one on the const, such as "(a: f32) => f32", or leave the type off.`;
}

export function typedSignature(
  decl: ContractSite,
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
