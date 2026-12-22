// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  Expression,
  FunctionExpression,
  Node,
  ParameterDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionExpression,
  isIdentifier,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../optional.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { voidT } from '../../../core/ir/types.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  THIS_CAPTURE,
  authorTypeText,
  fileFunctionsOf,
  type CaptureKey,
  type LoweringScope,
} from '../context.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { closureUse, readsUse, type ClosureUse } from './closures.js';
import { namesLocalFunction } from './local-functions.js';
import { captureArguments } from './local-functions/captures.js';
import { declaresFunction } from './local-functions/model.js';
import { constructorCallbackMessage, isValueConstructor } from './constructors.js';
import { misfit } from './function-types.js';
import { genericInstanceFor } from '../function-values/generic-instance.js';
import { askResultOf, resultCopyOf } from '../use-inference.js';
import { isAsyncOrGenerator } from '../semantic/async-generator.js';
import { isObjectType } from '../new-object.js';
import { referenceOf } from '../object-reference/written.js';
import { optionalDeclaredType, fitsOptional } from '../optional.js';
import { variableRefused } from '../refused-names.js';
import type { FunctionShape } from './function-types.js';
import { isMadeFunction, type FunctionArgument } from '../function-values/made-function.js';
import { writtenArgumentsOf } from '../syntax/written-arguments.js';
import { declaresParamDefault } from './param-defaults.js';

function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

function bare(e: Expression): Expression {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
}

function functionOfDeclaration(decl: Node, scope: LoweringScope): FuncDecl | undefined {
  const name = (decl as { name?: Node }).name;
  return name !== undefined && isIdentifier(name) ? scope.resolveCallee(name.text) : undefined;
}

export const capturesOfArgument = (
  node: ArrowFunction | FunctionExpression,
  scope: LoweringScope,
): CaptureKey[] => captureKeysOf(closureUse(node, declaresFunction), isArrowFunction(node), scope);

export const capturesOfReads = (
  site: Node,
  reads: readonly Node[],
  scope: LoweringScope,
): CaptureKey[] => captureKeysOf(readsUse(site, reads, declaresFunction), true, scope);

function captureKeysOf(use: ClosureUse, takesThis: boolean, scope: LoweringScope): CaptureKey[] {
  const keys: CaptureKey[] = use.captures.map((c) => c.decl);
  const add = (k: CaptureKey): void => {
    if (keys.includes(k)) return;
    if (k === THIS_CAPTURE) keys.unshift(k);
    else keys.push(k);
  };
  if (use.usesThis && takesThis && scope.resolve('this') !== undefined) add(THIS_CAPTURE);
  const file = fileFunctionsOf(scope.calleeTable());
  for (const d of use.calls) {
    const called = functionOfDeclaration(d, scope);
    for (const k of called === undefined ? [] : (file.captures.get(called.name) ?? [])) add(k);
  }
  return keys;
}

export function liftWritten(
  node: FunctionArgument,
  shape: FunctionShape,
  hint: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const made = isMadeFunction(node);
  const at = (made ? node.site : node).getStart(sourceFile);
  const keys = made
    ? capturesOfReads(node.site, node.reads, scope)
    : capturesOfArgument(node, scope);
  const refused = keys.some(
    (k) =>
      k !== THIS_CAPTURE &&
      k.getEnd() <= at &&
      scope.bindingOfDeclaration(k) === undefined &&
      variableRefused(k, sourceFile, diagnostics),
  );
  if (refused) return undefined;
  return scope.liftArgument(node, shape, hint, sourceFile, diagnostics);
}

// Why: a variable the argument reads that holds no value because a refusal stands in its declaration
// lifts nothing and says nothing more, since that refusal is the one diagnostic of the one mistake
// and "is not declared yet" would point away from it (Rule 12.4, #967).
export function functionArgument(
  node: Expression,
  index: number,
  param: ParameterDeclaration,
  shape: FunctionShape,
  owner: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const pname = isIdentifier(param.name) ? param.name.text : `#${String(index + 1)}`;
  const arg = writtenArgumentsOf(node)[index];
  if (arg === undefined) {
    push(
      diagnostics,
      sourceFile,
      node,
      `"${owner}" takes a function for "${pname}", "${shape.text}": hand one over by its name, ` +
        `or write it here as an arrow function.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const x = bare(arg);
  if (isArrowFunction(x) || isFunctionExpression(x)) {
    return liftWritten(x, shape, pname, scope, sourceFile, diagnostics);
  }
  if (isIdentifier(x)) {
    const decl =
      scope.resolveCallee(x.text) ??
      genericInstanceFor(x, shape.params, sourceFile, scope, diagnostics);
    if (decl !== undefined) {
      if (isValueConstructor(x.text) && !namesLocalFunction(x)) {
        push(
          diagnostics,
          sourceFile,
          x,
          constructorCallbackMessage(x.text, `"${owner}"`),
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      if (decl.stage !== undefined) {
        push(
          diagnostics,
          sourceFile,
          x,
          `"${x.text}" is a ${decl.stage} entry point, which the pipeline invokes and no call ` +
            `may; move its body into a function both can call.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      if (captureArguments(decl, x.text, x, sourceFile, scope, diagnostics) === undefined) {
        return undefined;
      }
      if (!scope.calleeReady(decl, x, sourceFile, diagnostics)) return undefined;
      const captured = fileFunctionsOf(scope.calleeTable()).captures.get(decl.name)?.length ?? 0;
      const own = decl.params.slice(captured).map((p) => p.type);
      const asked = shape.ret !== undefined && askResultOf(decl, x, sourceFile, shape.ret);
      const why = misfit(own, asked ? shape.ret! : decl.ret, shape, (i) =>
        declaresParamDefault(decl, captured + i),
      );
      if (why !== undefined) {
        push(
          diagnostics,
          sourceFile,
          x,
          `"${x.text}" ${why}, so it cannot be "${pname}" of "${owner}".`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      return (asked ? resultCopyOf(decl, shape.ret!, sourceFile) : undefined) ?? decl;
    }
    if (scope.declarationRefused(x.text)) return undefined;
    const message = scope.isGenericFunction(x.text)
      ? `"${x.text}" is generic, and which of its instances to hand over as "${pname}" of ` +
        `"${owner}" is written nowhere; write an arrow function that calls it here: ` +
        `"(…) => ${x.text}(…)".`
      : scope.resolve(x.text) !== undefined
        ? `"${x.text}" is a value, and "${pname}" of "${owner}" takes a function: hand one ` +
          `over by its name, or write it here as an arrow function.`
        : `"${x.text}" is no function this file declares, and "${pname}" of "${owner}" takes ` +
          `one: hand over one the file declares, or write an arrow function that calls it ` +
          `here, "(…) => ${x.text}(…)".`;
    push(diagnostics, sourceFile, x, message, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  push(
    diagnostics,
    sourceFile,
    arg,
    `"${pname}" of "${owner}" takes a function, and "${arg.getText(sourceFile)}" is no form it ` +
      `reads one from: hand over a name, an arrow function written there, a function value that a ` +
      `variable, a field, an element or a call holds, or a choice among those.`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}

export function argumentSignature(
  node: ArrowFunction | FunctionExpression,
  shape: FunctionShape,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
):
  | {
      readonly params: FuncDecl['params'][number][];
      readonly ret: ShaderType | undefined;
      readonly written: readonly (ParameterDeclaration | undefined)[];
    }
  | undefined {
  const refuse = (at: Node, message: string, code: TsCode): undefined => {
    push(diagnostics, sourceFile, at, message, code);
    return undefined;
  };
  if (isAsyncOrGenerator(node)) return undefined;
  if (node.typeParameters !== undefined) {
    return refuse(
      node.typeParameters[0]!,
      `A function written as an argument takes its types from "${shape.text}", and has no type parameters of its own.`,
      TS_CODES.FUNCTION_SHAPE,
    );
  }
  const wants =
    shape.rest === undefined
      ? shape.params
      : [
          ...shape.params,
          ...Array.from(
            { length: Math.max(0, node.parameters.length - shape.params.length) },
            () => shape.rest!,
          ),
        ];
  if (node.parameters.length > wants.length) {
    return refuse(
      node,
      `This function takes ${String(node.parameters.length)} parameter(s), and "${shape.text}" passes ${String(shape.params.length)}.`,
      TS_CODES.ARITY_MISMATCH,
    );
  }
  const names = new Set(
    node.parameters.flatMap((p) => (isIdentifier(p.name) ? [p.name.text] : [])),
  );
  const params: FuncDecl['params'][number][] = [];
  const written: (ParameterDeclaration | undefined)[] = [];
  for (const [i, want] of wants.entries()) {
    const p = node.parameters[i];
    if (p === undefined) {
      let name = `_${String(i + 1)}`;
      while (names.has(name)) name = `${name}_`;
      names.add(name);
      params.push({ name, type: want });
      written.push(undefined);
      continue;
    }
    if (!isIdentifier(p.name) || p.dotDotDotToken || p.initializer) {
      return refuse(
        p,
        'A parameter of a function written as an argument is a plain name, with no default, rest or destructuring.',
        TS_CODES.FUNCTION_SHAPE,
      );
    }
    let type = want;
    if (p.type !== undefined) {
      const mapped = optionalDeclaredType(
        mapTsTypeToShaderType(p.type, sourceFile, diagnostics),
        p.questionToken,
        `parameter "${p.name.text}?"`,
        sourceFile,
        diagnostics,
        authorTypeText,
      );
      if (mapped === undefined) return undefined;
      if (typeKey(mapped) !== typeKey(want)) {
        return refuse(
          p.type,
          `"${p.name.text}" is written ${authorTypeText(mapped)}, and "${shape.text}" passes ${authorTypeText(want)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
      }
      type = mapped;
    }
    const mode = isObjectType(type) ? referenceOf(p, sourceFile) : undefined;
    params.push({ name: p.name.text, type, ...(mode === undefined ? {} : { mode }) });
    written.push(p);
  }
  let ret = shape.ret;
  if (node.type !== undefined) {
    if (node.type.kind === SyntaxKind.VoidKeyword) ret = voidT;
    else {
      const mapped = mapTsTypeToShaderType(node.type, sourceFile, diagnostics);
      if (mapped === undefined) return undefined;
      if (
        shape.ret !== undefined &&
        typeKey(shape.ret) !== 'void' &&
        typeKey(mapped) !== typeKey(shape.ret) &&
        !fitsOptional(mapped, shape.ret)
      ) {
        return refuse(
          node.type,
          `This function returns ${authorTypeText(mapped)}, and "${shape.text}" returns ${authorTypeText(shape.ret!)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
      }
      ret = mapped;
    }
  }
  return { params, ret, written };
}
