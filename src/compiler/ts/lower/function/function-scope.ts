import type { Node, SourceFile } from 'typescript/ast';
import { isEnumDeclaration } from 'typescript/ast/is';
import type {
  BindingDecl,
  FuncDecl,
  ModuleVarDecl,
  OverrideDecl,
} from '../../../../core/ir/nodes.js';
import { madeFunctionDefault } from '../../function-values/default-refusal.js';
import { moduleConstant } from '../../abstract-const/module-constants.js';
import { TS_CODES } from '../../codes.js';
import {
  LoweringScope,
  authorTypeText,
  refusedDeclarationsOf,
  refusedModuleNames,
} from '../../context.js';
import {
  privateFieldTableOf,
  readonlyFieldTableOf,
  restrictedFieldTableOf,
  withheldTableOf,
} from '../../context/field-tables.js';
import { moduleIndexConst, moduleScalarValue } from '../../index-bound.js';
import { retargetIntLitCtx } from '../../lit-coerce.js';
import { moduleVarSourceName } from '../../module-var-names.js';
import { inferredModuleVar } from '../../module-vars.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { refusalWithin } from '../../semantic.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isInferredStorageAccess } from '../../storage-access.js';
import type { CollectedStruct } from '../../struct-model.js';
import type { DeclaredSymbolSink } from '../../symbols.js';
import { valueExprBinding } from '../expression-array/list-values.js';
import { createLoweringScope } from '../dispatch.js';
import type { ScopedConst } from '../function-signature/workgroup.js';
import { paramDefaultNodes, setParamDefault, unsupportedDefaultOf } from '../param-defaults.js';
import { namespaceNamesOf } from './namespace-names.js';
import { lowerLocalDefault } from '../local-default-reads.js';
import { pushDiag } from '../push-diag.js';
import { resourceStructsOf } from './resource-structs.js';
import { hostGlobalsOf } from '../../host-functions/registry.js';

export function functionScope(
  stub: FuncDecl,
  callees: Map<string, FuncDecl>,
  consts: readonly ScopedConst[],
  bindings: readonly BindingDecl[],
  structs: readonly CollectedStruct[],
  symbols: DeclaredSymbolSink | undefined,
  overrides: readonly OverrideDecl[],
  vars: readonly ModuleVarDecl[],
  sourceFile?: SourceFile,
  site?: Node,
): LoweringScope {
  const scope = createLoweringScope(callees, symbols);
  if (sourceFile) {
    for (const name of refusedModuleNames(sourceFile)) refusedDeclarationsOf(callees).add(name);
  }
  scope.setSite(site ?? sourceFile);
  scope.setStructs(structs.map((s) => s.decl));
  scope.setClassStructs(structs);
  scope.setPrivateFields(privateFieldTableOf(structs));
  scope.setWithheldFields(withheldTableOf(structs));
  scope.setReadonlyFields(readonlyFieldTableOf(structs));
  scope.setRestrictedFields(restrictedFieldTableOf(structs));
  scope.setBases(new Map(structs.filter((s) => s.bases).map((s) => [s.decl.name, s.bases!])));
  scope.setAbstractStructs(new Set(structs.filter((s) => s.abstract).map((s) => s.decl.name)));
  scope.setStaticHolders(
    new Map(
      structs
        .filter((s) => s.staticHolder !== undefined)
        .map((s) => [s.decl.name, s.staticHolder!] as const),
    ),
  );
  if (sourceFile) {
    scope.setEnums(sourceFile.statements.filter(isEnumDeclaration).map((e) => e.name.text));
    scope.setNamespaces(namespaceNamesOf(sourceFile));
  }
  scope.setStage(stub.stage);
  scope.setResourceStructs(resourceStructsOf(bindings, vars));
  scope.setReturnType(stub.ret);

  const defineOnce = (b: Parameters<LoweringScope['define']>[0]): void => {
    if (!scope.hasInCurrent(b.name)) scope.define(b);
  };
  for (const c of consts) {
    defineOnce({
      kind: 'module',
      name: c.name,
      type: c.type,
      mutable: false,
      constValue: moduleScalarValue(c),
      indexConstValue: moduleIndexConst(c, scope),
      ...valueExprBinding(c, scope),
      ...moduleConstant(sourceFile, c.name),
    });
  }
  for (const b of bindings) {
    defineOnce({
      kind: 'binding',
      name: b.name,
      type: b.type,
      mutable: b.access === 'read_write' || isInferredStorageAccess(sourceFile, b.name),
      space: b.space,
    });
  }
  for (const o of overrides)
    defineOnce({ kind: 'override', name: o.name, type: o.type, mutable: false });
  for (const g of sourceFile ? hostGlobalsOf(sourceFile) : [])
    scope.define({ kind: 'extern', name: g.name, irName: g.key, type: g.type, mutable: false });
  for (const v of vars) {
    const inferred = inferredModuleVar(v);
    defineOnce({
      kind: 'modvar',
      name: moduleVarSourceName(v),
      irName: v.name,
      type: v.type,
      mutable: true,
      space: v.space,
      ...(inferred !== undefined ? { inferred } : {}),
    });
  }
  scope.push();
  return scope;
}

export function ownedScope(...args: Parameters<typeof functionScope>): LoweringScope {
  const scope = functionScope(...args);
  scope.setOwner(args[0]);
  return scope;
}

export function lowerParamDefaults(
  stub: FuncDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  callees: Map<string, FuncDecl>,
  consts: readonly ScopedConst[],
  bindings: readonly BindingDecl[],
  structs: readonly CollectedStruct[],
  symbols: DeclaredSymbolSink | undefined,
  overrides: readonly OverrideDecl[],
  vars: readonly ModuleVarDecl[],
  final = false,
): boolean {
  const nodes = paramDefaultNodes(stub);
  if (nodes.length === 0) return false;
  let progressed = false;
  const scope = functionScope(
    stub,
    callees,
    consts,
    bindings,
    structs,
    symbols,
    overrides,
    vars,
    sourceFile,
    nodes[0]![1],
  );
  for (const [i, node] of nodes) {
    const want = stub.params[i]!.type;
    const before = diagnostics.length;
    const lowered = lowerLocalDefault(stub, i, final, node, diagnostics, (into) =>
      scope.lower.expression(node, sourceFile, scope, into, want),
    );
    const unmade = madeFunctionDefault(stub.params[i]!.name, want, diagnostics.slice(before));
    if (unmade !== undefined) {
      diagnostics.length = before;
      pushDiag(diagnostics, sourceFile, node, unmade, TS_CODES.UNSUPPORTED);
      continue;
    }
    if (!lowered) {
      if (
        final &&
        diagnostics.length === before &&
        !refusalWithin(node) &&
        unsupportedDefaultOf(stub, i) === undefined
      ) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `The default for "${stub.params[i]!.name}" calls a function whose own default waits ` +
            `on this one, so neither has a value. Write the value out here.`,
          TS_CODES.FUNCTION_SHAPE,
        );
      }
      continue;
    }
    const fixed = retargetIntLitCtx(lowered, node, want);
    if (typeKey(fixed.type) !== typeKey(want)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `The default for "${stub.params[i]!.name}" is ${authorTypeText(fixed.type)}, and the ` +
          `parameter is ${authorTypeText(want)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      continue;
    }
    setParamDefault(stub, i, fixed);
    progressed = true;
  }
  return progressed;
}
