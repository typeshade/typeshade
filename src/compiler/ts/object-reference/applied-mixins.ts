import { SyntaxKind } from 'typescript/ast';
import type { ClassDeclaration, ClassExpression, SourceFile } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { applyMixins, returnedClass, type MixinApplication } from '../mixins.js';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';
import { heritageTarget } from '../syntax/heritage-target.js';

const APPLIED = nodeRunTable<ClassDeclaration, MixinApplication>();
const BODIES = fileRunTable<readonly ClassExpression[]>();
const NONE: MixinApplication = { bases: [], bodies: [] };

function applicationOf(cls: ClassDeclaration): MixinApplication {
  const clause = cls.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword);
  const target = clause?.types[0] === undefined ? undefined : heritageTarget(clause.types[0]);
  if (target === undefined || target.kind === SyntaxKind.QualifiedName) return NONE;
  return applyMixins(cls.name?.text ?? '', target, cls.getSourceFile(), []) ?? NONE;
}

export function mixinsOver(cls: ClassDeclaration): MixinApplication {
  const known = APPLIED.get(cls);
  if (known !== undefined) return known;
  const { bases, bodies } = applicationOf(cls);
  const applied = { bases, bodies: [...bodies].reverse() };
  APPLIED.set(cls, applied);
  return applied;
}

export function mixinBodiesIn(sourceFile: SourceFile): readonly ClassExpression[] {
  const known = BODIES.get(sourceFile);
  if (known !== undefined) return known;
  const bodies = sourceFile.statements.flatMap((st) => {
    const body = isFunctionDeclaration(st) ? returnedClass(st) : undefined;
    return body === undefined ? [] : [body];
  });
  BODIES.set(sourceFile, bodies);
  return bodies;
}
