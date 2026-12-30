import { typeName } from '../../core/debug/type-names.js';
import type { ShaderType } from '../../core/ir/index.js';
import { NULL_ABSENCE, UNDEFINED_ABSENCE, type Shapes } from '../../core/results/shape.js';

export function showType(type: ShaderType, shapes: Shapes): string {
  if (type.kind === 'array') {
    const size = type.size === undefined ? '' : `, ${String(type.size)}`;
    return `array<${showType(type.elem, shapes)}${size}>`;
  }
  const choice = type.kind === 'struct' ? shapes.choiceOf(type) : undefined;
  if (choice === undefined || choice.kind === 'tagged') return typeName(type);
  const members = choice.kind === 'union' ? choice.members : [choice.inner];
  const absent = [
    ...((choice.absence & NULL_ABSENCE) === 0 ? [] : ['null']),
    ...((choice.absence & UNDEFINED_ABSENCE) === 0 ? [] : ['undefined']),
  ];
  return [...members.map((m) => showType(m, shapes)), ...absent].join(' | ');
}
