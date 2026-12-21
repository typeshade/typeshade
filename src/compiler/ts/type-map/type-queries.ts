import type { SourceFile } from 'typescript/ast';
import type { Project } from 'typescript/sync';
import type { SourceUnit } from '../program/compile-unit.js';

let ACTIVE: SourceUnit | undefined;

export function withTypeQueries<R>(unit: SourceUnit, use: () => R): R {
  const saved = ACTIVE;
  ACTIVE = unit;
  try {
    return use();
  } finally {
    ACTIVE = saved;
  }
}

export function typeQueryProjectOf(sourceFile: SourceFile): Project | undefined {
  return ACTIVE?.sourceFile === sourceFile ? ACTIVE.project : undefined;
}
