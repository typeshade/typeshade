import type { FunctionDeclaration } from 'typescript/ast';
import { implicitParameterNames } from '../implicit-parameters.js';
import { stageCallOfDeclaration } from '../stage-call.js';
import { writtenDecoratorsOf } from '../attribute-types.js';
import { isExported } from './function-signature/workgroup.js';

export const takesTypeArguments = (node: FunctionDeclaration): boolean =>
  (node.typeParameters?.length ?? 0) > 0 ||
  (writtenDecoratorsOf(node).length === 0 &&
    stageCallOfDeclaration(node) === undefined &&
    !isExported(node) &&
    implicitParameterNames(node).length > 0);

export const typeParameterOrder = (node: FunctionDeclaration): string[] => [
  ...(node.typeParameters ?? []).map((p) => p.name.text),
  ...implicitParameterNames(node),
];
