import ts from 'typescript';
import { hasInvariantDecorator } from '../../builtin-check.js';
import { returnBuiltinOf } from '../return-location.js';

export function invariantPositionAttr(
  parameter: ts.ParameterDeclaration,
  builtin: string | undefined,
): string | undefined {
  if (builtin !== 'position') return undefined;
  const typed = returnBuiltinOf(parameter.type)?.invariant === true;
  const decorated = hasInvariantDecorator(ts.getDecorators(parameter) ?? []);
  return typed || decorated ? '@invariant @builtin(position)' : undefined;
}
