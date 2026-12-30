import type { Node } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import { bodyTable, currentBody } from '../../source-file/body-notes.js';

interface Trial {
  readonly body: string;
  readonly types: Map<Node, ShaderType>;
}

const valueTypes = bodyTable<Node, ShaderType>();
const trials: Trial[] = [];

const ownTrials = (): Trial[] => trials.filter((trial) => trial.body === currentBody()).reverse();

export function captureValueTypes<T>(lower: () => T): { value: T; commit: () => void } {
  const trial = { body: currentBody(), types: new Map<Node, ShaderType>() };
  trials.push(trial);
  let value: T;
  try {
    value = lower();
  } finally {
    trials.pop();
  }
  return {
    value,
    commit: () => {
      for (const [node, type] of trial.types) noteValueType(node, type);
    },
  };
}

export function noteValueType(node: Node, type: ShaderType): void {
  const types = ownTrials()[0]?.types ?? valueTypes;
  types.set(node, type);
}

export const recordedValueType = (node: Node): ShaderType | undefined =>
  ownTrials()
    .find((trial) => trial.types.has(node))
    ?.types.get(node) ?? valueTypes.get(node);
