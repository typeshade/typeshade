import type { Node } from 'typescript/ast';
import { isConditionalType, isIndexedAccessType, isUnionType, type Type } from 'typescript/sync';
import { doubleQuoted } from '../quick-info/printed-text.js';
import { AMBIENT_PROGRAM_PATH } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';
import { tidyTypeText } from './declared-types.js';

const VECTOR_OR_MATRIX = /^(?:vec[234](?:[iub]|f64)?|mat[234]x[234](?:<f64>)?)$/;

export function mappedSourceOf(type: Type): Type | undefined {
  if (!type.isMappedType()) return undefined;
  const template = type.getTemplateType();
  const element = isConditionalType(template) ? template.getFalseType() : template;
  const elements = isUnionType(element) ? element.getTypes() : [element];
  return elements.find(isIndexedAccessType)?.getObjectType();
}

export function isReadView(type: Type): boolean {
  return (
    type.isMappedType() &&
    type.getSymbol()?.declarations[0]?.path === AMBIENT_PROGRAM_PATH &&
    isConditionalType(type.getTemplateType())
  );
}

export function readViewName(view: ProgramView, type: Type, at: Node): string | undefined {
  const source = isReadView(type) ? mappedSourceOf(type) : undefined;
  if (source === undefined) return undefined;
  const name = tidyTypeText(doubleQuoted(view.checker.typeToString(source, at)));
  return VECTOR_OR_MATRIX.test(name) ? name : undefined;
}
