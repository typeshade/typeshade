import type {
  BindingName,
  Node,
  ParameterDeclaration,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBindingElement,
  isBlock,
  isCaseBlock,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { setScopedNames, type ScopedName } from '../../../../core/ir/scoped-names.js';
import type { SourceSpan } from '../../../../core/ir/span.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import { spanOf } from '../../span.js';

interface Declared {
  readonly key: Node;
  readonly name: string;
  readonly region: Node;
  readonly whole?: Node | undefined;
  readonly param?: true | undefined;
}

export function recordScopedNames(
  stub: FuncDecl,
  node: Node,
  scope: LoweringScope,
  sourceFile: SourceFile,
  written: readonly (ParameterDeclaration | undefined)[] = [],
): void {
  const names: ScopedName[] = [];
  const add = (d: Declared, captured: boolean): void => {
    const binding = scope.bindingOfDeclaration(d.key);
    names.push({
      source: d.name,
      ir: binding === undefined ? undefined : irNameOf(binding),
      span: regionSpan(sourceFile, d.region),
      nameSpan: captured || d.whole === undefined ? undefined : spanOf(sourceFile, d.whole),
      param: d.param,
    });
  };
  const own = new Set<Node>();
  if (isFunctionLike(node))
    for (const d of declaredBy(node)) {
      own.add(d.key);
      add(d, false);
    }
  for (const p of written)
    if (p !== undefined) for (const d of parameterNames(p)) if (!own.has(d.key)) add(d, false);
  for (let outer = node.parent; outer !== undefined; outer = outer.parent)
    if (isFunctionLike(outer))
      for (const d of declaredBy(outer)) if (encloses(d.region, node)) add(d, true);
  setScopedNames(stub, names);
}

const encloses = (region: Node, node: Node): boolean =>
  region.pos <= node.pos && node.end <= region.end;

function regionSpan(sourceFile: SourceFile, region: Node): SourceSpan {
  if (!isVariableDeclarationList(region)) return spanOf(sourceFile, region);
  const loop = spanOf(sourceFile, region.parent);
  const from = spanOf(sourceFile, region);
  return { ...from, length: loop.start + loop.length - from.start, ...endOf(loop) };
}

const endOf = (span: SourceSpan): Pick<SourceSpan, 'endLine' | 'endCharacter'> => ({
  endLine: span.endLine,
  endCharacter: span.endCharacter,
});

function parameterNames(param: ParameterDeclaration): Declared[] {
  return binders(param.name, param).map((b) => ({ ...b, region: param.parent, param: true }));
}

function declaredBy(fn: Node & { readonly parameters?: unknown }): Declared[] {
  const out: Declared[] = [];
  const walk = (at: Node): void => {
    if (isFunctionDeclaration(at) && at.name !== undefined)
      out.push({ key: at, name: at.name.text, region: regionOf(at) });
    if (isFunctionLike(at)) return;
    if (isVariableDeclaration(at)) out.push(...variableNames(at));
    at.forEachChild(walk);
  };
  const { parameters, body } = fn as unknown as {
    readonly parameters: Iterable<ParameterDeclaration>;
    readonly body?: Node;
  };
  for (const p of parameters) out.push(...parameterNames(p));
  if (body !== undefined) walk(body);
  return out;
}

function variableNames(decl: VariableDeclaration): Declared[] {
  const region = regionOf(decl);
  return binders(decl.name, decl).map((b) => ({ ...b, region, whole: decl }));
}

function binders(name: BindingName, declaration: Node): { key: Node; name: string }[] {
  if (isIdentifier(name)) return [{ key: declaration, name: name.text }];
  return [...name.elements].flatMap((e) =>
    isBindingElement(e) && e.name !== undefined ? binders(e.name, e) : [],
  );
}

function regionOf(declaration: Node): Node {
  const list = declaration.parent;
  if (
    isVariableDeclarationList(list) &&
    (isForStatement(list.parent) || isForOfStatement(list.parent) || isForInStatement(list.parent))
  )
    return list;
  let at = declaration.parent;
  while (!isBlock(at) && !isCaseBlock(at) && at.parent !== undefined) at = at.parent;
  return at;
}
