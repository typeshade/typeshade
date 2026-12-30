import type {
  BindingName,
  Identifier,
  Node,
  ParameterDeclaration,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBindingElement,
  isBlock,
  isCaseBlock,
  isCaseClause,
  isDefaultClause,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isParameterDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { setScopedNames, type ScopedName } from '../../../../core/ir/scoped-names.js';
import type { SourceSpan } from '../../../../core/ir/span.js';
import { irNameOf, type LoweringScope } from '../../context.js';
import { authoredParamName } from '../authored-param-name.js';
import { spanOf } from '../../span.js';
import { writtenName } from '../../written-context.js';

interface Region {
  readonly from: Node;
  readonly to: Node;
}

interface Declared {
  readonly key: Node;
  readonly name: string;
  readonly region: Region;
  readonly whole?: Node | undefined;
  readonly clause?: Node | undefined;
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
      clause: captured || d.clause === undefined ? undefined : spanOf(sourceFile, d.clause),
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
  setScopedNames(stub, [...names, ...copiedParams(stub, names)]);
}

function copiedParams(stub: FuncDecl, names: readonly ScopedName[]): ScopedName[] {
  return stub.params.flatMap((p) => {
    const authored = authoredParamName(p);
    const copy = names.find((n) => n.param === true && n.source === authored);
    if (authored === p.name || copy === undefined || copy.ir === p.name) return [];
    return [{ ...copy, ir: p.name }];
  });
}

const encloses = ({ from, to }: Region, node: Node): boolean =>
  from.pos <= node.pos && node.end <= to.end;

function regionSpan(sourceFile: SourceFile, { from, to }: Region): SourceSpan {
  const first = spanOf(sourceFile, from);
  const last = spanOf(sourceFile, to);
  return {
    ...first,
    length: last.start + last.length - first.start,
    endLine: last.endLine,
    endCharacter: last.endCharacter,
  };
}

function parameterNames(param: ParameterDeclaration): Declared[] {
  return binders(param.name, param).map((b) => ({
    ...b,
    region: whole(param.parent),
    param: true,
  }));
}

function declaredBy(fn: Node): Declared[] {
  const out: Declared[] = [];
  const walk = (at: Node): void => {
    if (isFunctionDeclaration(at) && at.name !== undefined)
      out.push({ key: at, name: writtenName(at.name), region: regionOf(at) });
    if (isFunctionLike(at)) return;
    if (isVariableDeclaration(at)) out.push(...variableNames(at));
    at.forEachChild(walk);
  };
  fn.forEachChild((child) => {
    if (isParameterDeclaration(child)) out.push(...parameterNames(child));
    else walk(child);
  });
  return out;
}

function variableNames(decl: VariableDeclaration): Declared[] {
  const region = regionOf(decl);
  const clause = isCaseBlock(region.to) ? clauseOf(decl) : undefined;
  return binders(decl.name, decl).map((b) => ({
    ...b,
    region,
    whole: decl,
    clause,
  }));
}

function clauseOf(node: Node): Node | undefined {
  let at: Node | undefined = node.parent;
  while (at !== undefined && !isCaseClause(at) && !isDefaultClause(at)) at = at.parent;
  return at;
}

function binders(name: BindingName, declaration: Node): { key: Node; name: string }[] {
  if (isIdentifier(name)) return [{ key: declaration, name: writtenName(name as Identifier) }];
  return [...name.elements].flatMap((e) =>
    isBindingElement(e) && e.name !== undefined ? binders(e.name, e) : [],
  );
}

const whole = (node: Node): Region => ({ from: node, to: node });

function regionOf(declaration: Node): Region {
  const list = declaration.parent;
  if (isVariableDeclarationList(list)) {
    const loop = list.parent;
    if (isForStatement(loop)) return whole(loop);
    if (isForOfStatement(loop) || isForInStatement(loop)) return { from: list, to: loop };
  }
  let at = declaration.parent;
  while (!isBlock(at) && !isCaseBlock(at) && at.parent !== undefined) at = at.parent;
  return whole(at);
}
