// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../../core/ir/span.js';
import { spanOf } from '../../span.js';
import { u32T, type ShaderType } from '../../../../core/ir/types.js';
import { fileRunTable } from '../../source-file/run-state.js';

export interface WrittenOrigin {
  readonly kind: 'written';
  readonly node: Node;
  readonly application?: CallExpression;
}

export type Origin =
  | WrittenOrigin
  | { readonly kind: 'method'; readonly name: string }
  | { readonly kind: 'held'; readonly from: string };

interface Marks {
  __origin?: Origin;
  __comparedAs?: Origin;
}

const marks = (of: FuncDecl | Expr): Marks => of as Marks;

export const originAt = (node: Node, application?: CallExpression): WrittenOrigin => ({
  kind: 'written',
  node,
  ...(application === undefined ? {} : { application }),
});

export function setOrigin(decl: FuncDecl, origin: Origin | undefined): void {
  if (origin !== undefined) marks(decl).__origin = origin;
}

export const originOf = (decl: FuncDecl): Origin | undefined => marks(decl).__origin;

export function stripOrigins(funcs: readonly FuncDecl[]): void {
  for (const f of funcs) delete marks(f).__origin;
}

export function comparedFunction(type: ShaderType, origin: Origin): Expr {
  const value: Expr = {
    op: 'construct',
    type,
    args: [{ op: 'lit', type: u32T, value: 0 }],
  };
  marks(value).__comparedAs = origin;
  return value;
}

export const comparedAs = (value: Expr): Origin | undefined => marks(value).__comparedAs;

export function placeStub(
  stub: FuncDecl,
  sourceFile: SourceFile,
  node: Node,
  origin: Origin = originAt(node),
): void {
  (stub as { span?: SourceSpan }).span = spanOf(sourceFile, node);
  setOrigin(stub, origin);
}

interface Templates {
  readonly file: ReadonlyMap<string, { readonly node: Node }>;
  readonly local: ReadonlyMap<string, { readonly fn: { readonly node: Node } }>;
}

const templates = fileRunTable<Templates>();

export function noteTemplates(
  sourceFile: SourceFile,
  file: Templates['file'],
  local: Templates['local'],
): void {
  templates.set(sourceFile, { file, local });
}

export function templateOf(sourceFile: SourceFile, emitted: string): Node | undefined {
  const known = templates.get(sourceFile);
  return known?.file.get(emitted)?.node ?? known?.local.get(emitted)?.fn.node;
}
