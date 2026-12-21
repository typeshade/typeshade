// Implements: Rule 6.1 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { ClassDeclaration, Node, SourceFile } from 'typescript/ast';
import {
  canHaveModifiers,
  isClassDeclaration,
  isExportDeclaration,
  isNamedExports,
} from 'typescript/ast/is';
import type { BindingDecl, StructDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { layoutOf } from '../../core/manifest.js';
import { authorTypeText } from './context.js';

export interface ResourceClassFacts {
  readonly name: string;
  readonly abstract: boolean;
  readonly layoutProblem?: string;
}

export function classProblem(
  struct: string,
  facts: ResourceClassFacts | undefined,
): string | undefined {
  if (facts === undefined) return `its type ${struct} is no class the module exports`;
  if (facts.abstract) return `its class ${facts.name} is abstract`;
  return facts.layoutProblem;
}

export type HostResource =
  | {
      readonly kind: 'resource';
      readonly resource: 'Uniform' | 'Buffer';
      readonly struct: ShaderType & { kind: 'struct' };
      readonly cls: string;
      readonly length?: number | null;
    }
  /** A uniform or storage binding that is no host resource, and why. */
  | { readonly kind: 'none'; readonly why: string }
  /** A texture, a sampler, or a binding with no type: not a buffer at all. */
  | { readonly kind: 'other' };

export function hostResourceOf(
  b: BindingDecl,
  classOf: (struct: string, layout: 'u' | 's') => ResourceClassFacts | undefined,
): HostResource {
  const t = b.type;
  if (b.space === 'uniform' && t.kind === 'struct') {
    const facts = classOf(t.name, 'u');
    const why = classProblem(t.name, facts);
    return why !== undefined
      ? { kind: 'none', why }
      : { kind: 'resource', resource: 'Uniform', struct: t, cls: facts!.name };
  }
  if (b.space === 'storage' && t.kind === 'array' && t.elem.kind === 'struct') {
    if (t.sizeOverride !== undefined)
      return {
        kind: 'none',
        why: 'a storage array whose size is an override has no length a host resource takes',
      };
    const facts = classOf(t.elem.name, 's');
    const why = classProblem(t.elem.name, facts);
    return why !== undefined
      ? { kind: 'none', why }
      : {
          kind: 'resource',
          resource: 'Buffer',
          struct: t.elem,
          cls: facts!.name,
          length: t.size ?? null,
        };
  }
  if (b.space === 'uniform' || b.space === 'storage')
    return {
      kind: 'none',
      why: 'only a uniform of a class and a storage array of a class are host resources at milestone 1 of change 0138',
    };
  return { kind: 'other' };
}

export function exportedByList(sourceFile: SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const stmt of sourceFile.statements)
    if (
      isExportDeclaration(stmt) &&
      !stmt.isTypeOnly &&
      stmt.moduleSpecifier === undefined &&
      stmt.exportClause !== undefined &&
      isNamedExports(stmt.exportClause)
    )
      for (const el of stmt.exportClause.elements)
        if (!el.isTypeOnly && !out.has((el.propertyName ?? el.name).text))
          out.set((el.propertyName ?? el.name).text, el.name.text);
  return out;
}

const hasModifier = (node: Node, kind: SyntaxKind): boolean =>
  canHaveModifiers(node) && (node.getModifiers()?.some((m) => m.kind === kind) ?? false);

export function classDeclarationIn(
  sourceFile: SourceFile,
  name: string,
): ClassDeclaration | undefined {
  return sourceFile.statements.find(
    (s): s is ClassDeclaration => isClassDeclaration(s) && s.name?.text === name,
  );
}

export function classInFile(
  sourceFile: SourceFile,
  structs: ReadonlyMap<string, StructDecl>,
): (struct: string, layout: 'u' | 's') => ResourceClassFacts | undefined {
  const listed = exportedByList(sourceFile);
  return (struct, layout) => {
    const decl = classDeclarationIn(sourceFile, struct);
    if (decl === undefined || !structs.has(struct)) return undefined;
    const name = hasModifier(decl, SyntaxKind.ExportKeyword) ? struct : listed.get(struct);
    if (name === undefined || hasModifier(decl, SyntaxKind.DefaultKeyword)) return undefined;
    const t: ShaderType = { kind: 'struct', name: struct };
    const l =
      layout === 'u'
        ? layoutOf(t, 'std140', structs, authorTypeText)
        : layoutOf({ kind: 'array', elem: t }, 'std430', structs, authorTypeText);
    return {
      name,
      abstract: hasModifier(decl, SyntaxKind.AbstractKeyword),
      ...('none' in l ? { layoutProblem: l.none } : {}),
    };
  };
}
