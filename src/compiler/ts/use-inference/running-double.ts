// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).

import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { f64T, isF64, type ShaderType } from '../../../core/ir/types.js';
import { currentTypeArguments } from '../generics.js';
import { retargetDeclaredIntLit } from '../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { fileRunTable } from '../source-file/run-state.js';
import { keyOf } from '../use-inference-copies.js';
import { holdsDoubles } from '../widen-to-double.js';

type Reading = 'f64' | 'f32';

interface Starts {
  readonly settled: Map<object, Map<string, Reading>>;
  readonly misfits: Map<object, Set<string>>;
}

const tables = fileRunTable<Starts>();

function instanceKey(elem: ShaderType): string {
  const bound = [...(currentTypeArguments() ?? [])].map(([name, t]) => `${name}=${typeKey(t)}`);
  return [typeKey(elem), ...bound].join('|');
}

const readingOf = (sourceFile: SourceFile, start: Expression, elem: ShaderType) =>
  tables.get(sourceFile)?.settled.get(keyOf(start))?.get(instanceKey(elem));

export function runningDouble(
  sourceFile: SourceFile,
  start: Expression,
  elem: ShaderType,
): ShaderType | undefined {
  return readingOf(sourceFile, start, elem) === 'f64' ? f64T : undefined;
}

const mentionsDoubles = (sourceFile: SourceFile): boolean => /f64/i.test(sourceFile.text);

export function noteMisfit(
  sourceFile: SourceFile,
  start: Expression,
  value: Expr,
  elem: ShaderType,
): void {
  const reading = readingOf(sourceFile, start, elem);
  const hasAnother =
    reading === undefined
      ? mentionsDoubles(sourceFile) &&
        !isF64(value.type) &&
        isF64(retargetDeclaredIntLit(value, start, f64T).type)
      : reading === 'f64' && !holdsDoubles(elem);
  if (!hasAnother) return;
  let table = tables.get(sourceFile);
  if (table === undefined)
    tables.set(sourceFile, (table = { settled: new Map(), misfits: new Map() }));
  const key = keyOf(start);
  let instances = table.misfits.get(key);
  if (instances === undefined) table.misfits.set(key, (instances = new Set()));
  instances.add(instanceKey(elem));
}

export function settleRunningDoubles(sourceFile: SourceFile, othersChanged: boolean): boolean {
  const table = tables.get(sourceFile);
  if (table === undefined || table.misfits.size === 0) return false;
  if (!othersChanged) {
    for (const [start, instances] of table.misfits) {
      let readings = table.settled.get(start);
      if (readings === undefined) table.settled.set(start, (readings = new Map()));
      for (const i of instances) readings.set(i, readings.has(i) ? 'f32' : 'f64');
    }
  }
  table.misfits.clear();
  return !othersChanged;
}
