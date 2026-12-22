import type { Node } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import { nodeRunTable } from '../../source-file/run-state.js';

const valueTypes = nodeRunTable<Node, ShaderType>();
const valueTypeTrials: Map<Node, ShaderType>[] = [];

export function captureValueTypes<T>(lower: () => T): { value: T; commit: () => void } {
  const trial = new Map<Node, ShaderType>();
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

export function noteValueType(node: Node, type: ShaderType): void {
  const trial = valueTypeTrials.at(-1);
  if (trial === undefined) valueTypes.set(node, type);
  else trial.set(node, type);
}

export function recordedValueType(node: Node): ShaderType | undefined {
  for (let i = valueTypeTrials.length - 1; i >= 0; i--) {
    const type = valueTypeTrials[i]!.get(node);
    if (type !== undefined) return type;
  }
  return valueTypes.get(node);
}
