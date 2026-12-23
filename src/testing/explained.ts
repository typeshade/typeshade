import { compile } from '../compiler/ts/compile.js';
import { renderPart } from '../compiler/ts/render-part.js';
import { byPlace, type Count } from '../core/explain/count.js';
import {
  explainModule,
  type FunctionCost,
  type ModuleCost,
  type TargetCost,
} from '../core/explain/explain.js';
import { placeOf } from '../core/explain/origins.js';

export function explained(
  source: string,
  others: Readonly<Record<string, string>> = {},
): ModuleCost {
  const compiled = compile(source, { fileName: '/p/a.shade.ts', readDocument: (f) => others[f] });
  const errors = compiled.diagnostics.filter((d) => d.category === 'error');
  if (errors.length > 0) throw new Error(errors.map((d) => d.message).join('\n'));
  return explainModule(compiled.module, renderPart);
}

export function costIn(cost: ModuleCost, target: 'wgsl' | 'glsl', entry = 0): TargetCost {
  const report = cost.entries[entry]![target];
  if (!('loops' in report)) throw new Error(`no numbers for ${target}: ${JSON.stringify(report)}`);
  return report;
}

export const said = (c: Count): number | string =>
  c.value ?? c.unknown.map((u) => `${String(u.line)}: ${u.reason}`).join('; ');

export function mostRunFirst(functions: readonly FunctionCost[]): readonly FunctionCost[] {
  const runs = (f: FunctionCost): number => f.atMostInOneRun.value ?? Number.MAX_VALUE;
  const at = ({ decl }: FunctionCost) => placeOf((decl.nameSpan ?? decl.span)!);
  return [...functions].sort((a, b) => runs(b) - runs(a) || byPlace(at(a), at(b)));
}
