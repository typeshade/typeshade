import type { Node } from 'typescript/ast';
import type { Project } from 'typescript/sync';
import type { SourceUnit } from '../program/compile-unit.js';

let activeUnit: SourceUnit | undefined;

export function withTypeQueries<R>(unit: SourceUnit, use: () => R): R {
  const saved = activeUnit;
  activeUnit = unit;
  try {
    return use();
  } finally {
    activeUnit = saved;
  }
}

export function typeQueryProjectOf(node: Node): Project | undefined {
  return activeUnit?.sourceFile === node.getSourceFile() ? activeUnit.project : undefined;
}
