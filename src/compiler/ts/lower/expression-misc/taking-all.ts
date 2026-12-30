import type { Expression, SourceFile } from 'typescript/ast';
import { madeName } from '../../../../core/ir/marked-names.js';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { typeKey, voidT, type ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { nameHelper } from '../../function-values/state.js';
import { isReference } from '../../sequence/old-reads.js';
import { lowerIntoPlace } from '../counter-reading.js';
import { hasEffect } from '../hoist-order.js';
import { shareParamDefaults } from '../param-defaults.js';

export const takesAnObject = (decl: FuncDecl, leading: number): boolean =>
  decl.params.slice(leading).some((p) => p.mode === 'inout' || isReference(p.type));

export function takingAll(
  decl: FuncDecl,
  dropped: readonly Expression[],
  wanted: (i: number) => ShaderType | undefined,
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  if (!dropped.some(hasEffect)) return decl;
  const more: FuncDecl['params'][number][] = [];
  for (const [i, arg] of dropped.entries()) {
    const value = scope.withoutTrace(() =>
      lowerIntoPlace(arg, wanted(i), sourceFile, scope, diagnostics),
    );
    if (value === undefined) return undefined;
    more.push({ name: madeName(`dropped${String(i)}`), type: value.type });
  }
  const ret = decl.ret ?? voidT;
  const call: Expr = {
    op: 'call',
    type: ret,
    fn: decl.name,
    args: decl.params.map((p) => ({ op: 'param', type: p.type, name: p.name })),
    declRef: decl,
  };
  const built = scope.buildFunction(
    `all|${decl.name}|${more.map((p) => `${typeKey(p.type)} ${authorTypeText(p.type)}`).join('|')}`,
    'call_all',
    shown,
    [],
    (name) => ({
      name,
      params: [...decl.params, ...more],
      ret,
      body: [ret.kind === 'void' ? { s: 'call', expr: call } : { s: 'return', expr: call }],
    }),
  );
  if (built !== undefined) {
    nameHelper(sourceFile, built.name, shown);
    shareParamDefaults(decl, built);
  }
  return built;
}
