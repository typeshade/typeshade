import { implicitParameterNames } from '../implicit-parameters.js';
import { stageCallOfFunction } from '../stage-call.js';
import { writtenDecoratorsOf } from '../attribute-types.js';
import { isExportedFunction, type DeclaredFunction } from './declared-function.js';

export const takesTypeArguments = (node: DeclaredFunction): boolean =>
  (node.typeParameters?.length ?? 0) > 0 ||
  (writtenDecoratorsOf(node).length === 0 &&
    stageCallOfFunction(node) === undefined &&
    !isExportedFunction(node) &&
    implicitParameterNames(node).length > 0);

export const typeParameterOrder = (node: DeclaredFunction): string[] => [
  ...(node.typeParameters ?? []).map((p) => p.name.text),
  ...implicitParameterNames(node),
];
