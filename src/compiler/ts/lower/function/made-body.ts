import type { SourceFile } from 'typescript/ast';
import { setOrigin } from '../../function-values/identity/origin.js';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { u32T, voidT, type ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText, THIS_CAPTURE, type LoweringScope } from '../../context.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { madeParameters, type MadeFunction } from '../../function-values/made-function.js';
import { settledFunction } from '../../function-values/widen.js';
import { literalCapturePrologue } from '../../object-classes/prologue.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { spanOf, withSpan } from '../../span.js';
import { ctorParts } from '../class-methods/construct.js';
import { readsUse } from '../closures.js';
import { declaresFunction } from '../local-functions/declares-function.js';
import { enterLocalFunctionScope } from '../local-functions/enter-scope.js';
import type { FunctionShape } from '../function-types.js';
import type { ArgumentCaptures } from './argument-captures.js';
import { recordScopedNames } from './scoped-names.js';
import { retargetIntLit } from '../../lit-coerce.js';
import { defineParamReceiver } from './param-receiver.js';
import { writtenFnName } from '../../joined-names/written-fn-name.js';

function voidStatements(value: Expr): Stmt[] {
  if (value.op === 'call') return [{ s: 'call', expr: value }];
  if (value.op === 'matchExpr') {
    return [
      {
        s: 'switch',
        scrut: value.scrutinee,
        cases: value.cases.map(([tag, call]) => ({ values: [tag], body: voidStatements(call) })),
        defaultBody: voidStatements(value.default),
      },
    ];
  }
  if (value.op === 'select') {
    return [
      {
        s: 'if',
        arms: [{ cond: value.cond, body: voidStatements(value.ifTrue) }],
        elseBody: voidStatements(value.ifFalse),
      },
    ];
  }
  return [];
}

export const stubOfMade = (
  made: MadeFunction,
  name: string,
  shape: FunctionShape,
  sf: SourceFile,
  scope: LoweringScope,
): FuncDecl => {
  const stub = withSpan(
    { name, params: madeParameters(made, shape.params), ret: shape.ret ?? voidT, body: [] },
    sf,
    made.site,
  );
  setOrigin(stub, made.stands?.(scope));
  return stub;
};

export function fillMadeBody(
  made: MadeFunction,
  stub: FuncDecl,
  scope: LoweringScope,
  held: ArgumentCaptures,
  outer: LoweringScope,
  infers: boolean,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const receiver = held.receiver;
  scope.setOwner(stub);
  scope.setOwnerNode(outer.ownerNode());
  scope.setSuperMethods(receiver?.superMethods ?? outer.superMethods());
  scope.setLocalFunctions(outer.localFunctions());
  scope.setStaticClass(outer.staticClass());
  const prologue: Stmt[] = [];
  if (receiver?.mode === 'param') {
    defineParamReceiver(scope, receiver.type);
  } else if (receiver !== undefined) {
    prologue.push(...ctorParts(receiver, scope, sourceFile, diagnostics).prologue);
  }
  const self = scope.resolve('this');
  if (self !== undefined) scope.bindDeclaration(THIS_CAPTURE, self);
  const use = () => readsUse(made.site, made.reads, declaresFunction);
  enterLocalFunctionScope(held.captures, scope, stub, use, sourceFile, diagnostics);
  const locals = literalCapturePrologue(stub, scope, sourceFile);
  const typeOf = (name: string): ShaderType =>
    stub.params.find((p) => p.name === name)?.type ?? u32T;
  const lowered = made.value({
    scope,
    sourceFile,
    diagnostics,
    param: (name) => ({ op: 'param', type: typeOf(name), name }),
  });
  const site = { node: made.site, sourceFile, scope, diagnostics };
  const value =
    lowered === undefined || infers || typeKey(stub.ret) === 'void'
      ? lowered
      : settledFunction(retargetIntLit(lowered, made.site, stub.ret), stub.ret, site);
  if (value !== undefined && infers) (stub as { ret: ShaderType }).ret = value.type;
  const body: Stmt[] =
    value === undefined
      ? []
      : typeKey(stub.ret) === 'void'
        ? voidStatements(value).map((s) => withSpan(s, sourceFile, made.site))
        : [withSpan({ s: 'return', expr: value }, sourceFile, made.site)];
  (stub as { body: readonly Stmt[] }).body = [...locals, ...prologue, ...body];
  recordScopedNames(stub, made.site, scope, sourceFile);
  if (value === undefined || typeKey(stub.ret) === 'void') return;
  if (typeKey(value.type) !== typeKey(stub.ret)) {
    diagnostics.push(
      diagnosticAtSpan(
        sourceFile,
        spanOf(sourceFile, made.site),
        made.site,
        `Function "${writtenFnName(sourceFile, stub)}" returns ${authorTypeText(stub.ret)} where its calls use it and ` +
          `${authorTypeText(value.type)} at a "return"; a function returns one type (Rule 8.19): ` +
          `make them agree, or write the return type.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
  }
}
