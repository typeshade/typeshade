import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isEnumDeclaration, isTypeNode } from 'typescript/ast/is';
import { isNumberLiteralType, isUnionType } from 'typescript/sync';
import type { Project, Type } from 'typescript/sync';
import { ISOLATED_OPTIONS, withInMemoryProject } from '../program/in-memory-program.js';
import { typeQueryProjectOf } from './type-queries.js';

const RECORD_FILE = '/numeric-record.ts';

function typeNodeAt(root: Node, start: number, end: number): TypeNode | undefined {
  let found: TypeNode | undefined;
  const visit = (node: Node): void => {
    if (found !== undefined || node.end < start || node.pos > end) return;
    if (isTypeNode(node) && node.getStart() === start && node.end === end) found = node;
    else node.forEachChild(visit);
  };
  visit(root);
  return found;
}

function namesAnEmptyEnum(type: Type, project: Project): boolean {
  const declarations = type.getSymbol()?.declarations ?? [];
  return declarations.some((handle) => {
    const declaration = handle.resolve(project);
    return (
      declaration !== undefined &&
      isEnumDeclaration(declaration) &&
      declaration.members.length === 0
    );
  });
}

function valuesOf(project: Project, node: TypeNode): readonly number[] | undefined {
  const type = project.checker.getTypeFromTypeNode(node);
  if (namesAnEmptyEnum(type, project)) return [];
  const members = isUnionType(type) ? type.getTypes() : [type];
  if (!members.every(isNumberLiteralType)) return undefined;
  return [...new Set(members.map((member) => member.value))].sort((a, b) => a - b);
}

export function numericRecordValues(
  node: TypeNode,
  sourceFile: SourceFile,
): readonly number[] | undefined {
  const own = typeQueryProjectOf(sourceFile);
  if (own !== undefined) return valuesOf(own, node);
  const files = [{ fileName: RECORD_FILE, text: sourceFile.text }];
  return withInMemoryProject(files, ISOLATED_OPTIONS, (project) => {
    const copy = project.program.getSourceFile(RECORD_FILE);
    const twin = copy && typeNodeAt(copy, node.getStart(sourceFile), node.end);
    return twin === undefined ? undefined : valuesOf(project, twin);
  });
}
