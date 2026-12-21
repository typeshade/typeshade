import type { ts } from '../../api/index.js';
import type { ShaderType } from '../../../../core/ir/types.js';

const valueTypes = new WeakMap<ts.Node, ShaderType>();
const valueTypeTrials: Map<ts.Node, ShaderType>[] = [];

export function captureValueTypes<T>(lower: () => T): { value: T; commit: () => void } {
  const trial = new Map<ts.Node, ShaderType>();
  valueTypeTrials.push(trial);
  let value: T;
  try {
    value = lower();
  } finally {
    valueTypeTrials.pop();
  }
  return {
    value,
    commit: () => {
      for (const [node, type] of trial) noteValueType(node, type);
    },
  };
}

export function noteValueType(node: ts.Node, type: ShaderType): void {
  const trial = valueTypeTrials.at(-1);
  if (trial === undefined) valueTypes.set(node, type);
  else trial.set(node, type);
}

export function recordedValueType(node: ts.Node): ShaderType | undefined {
  for (let i = valueTypeTrials.length - 1; i >= 0; i--) {
    const type = valueTypeTrials[i]!.get(node);
    if (type !== undefined) return type;
  }
  return valueTypes.get(node);
}
