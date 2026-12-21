import type { Decorator, FunctionDeclaration, Node, ParameterDeclaration } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isParameterDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { EstreeNode, PlacedNode } from './estree.js';

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'TSDeclareFunction']);
const EXPORT_TYPES = new Set(['ExportNamedDeclaration', 'ExportDefaultDeclaration']);

export interface WrittenDecorator {
  readonly text: string;
  readonly start: number;
  readonly source: string;
}

export const writtenDecorator = (decorator: Decorator): WrittenDecorator => ({
  text: decorator.getText(),
  start: decorator.getStart(),
  source: decorator.getSourceFile().text,
});

export class UnplacedDecoratorError extends Error {
  readonly loc: { start: { line: number; column: number } };

  constructor(decorator: Decorator | WrittenDecorator, reason: string) {
    const written = 'source' in decorator ? decorator : writtenDecorator(decorator);
    const before = written.source.slice(0, written.start);
    const lineStart = before.lastIndexOf('\n') + 1;
    const at = { line: before.split('\n').length - 1, character: before.length - lineStart };
    super(
      `@typeshade/prettier-plugin cannot place "${written.text}": ${reason}. ` +
        'It formats a decorator on a function declaration or on a parameter of a function, and ' +
        'it never drops one, so the file is left as it is.',
    );
    this.name = 'UnplacedDecoratorError';
    this.loc = { start: { line: at.line + 1, column: at.character + 1 } };
  }
}

export class HostIndex {
  private readonly byEnd = new Map<number, PlacedNode[]>();

  constructor(placed: readonly PlacedNode[]) {
    for (const entry of placed) {
      const end = entry.node.range[1];
      const list = this.byEnd.get(end) ?? [];
      list.push(entry);
      this.byEnd.set(end, list);
    }
  }

  hostOf(decorator: Decorator): EstreeNode {
    const owner = decorator.parent;
    if (isFunctionDeclaration(owner)) return this.functionHost(decorator, owner);
    if (isParameterDeclaration(owner)) return this.parameterHost(decorator, owner);
    throw new UnplacedDecoratorError(decorator, `it is on ${describeOwner(owner)}`);
  }

  private find(end: number, accept: (entry: PlacedNode) => boolean): PlacedNode | undefined {
    return (this.byEnd.get(end) ?? []).find(accept);
  }

  private functionHost(decorator: Decorator, owner: FunctionDeclaration): EstreeNode {
    const fn = this.find(owner.end, (entry) => FUNCTION_TYPES.has(entry.node.type));
    if (!fn) throw new UnplacedDecoratorError(decorator, 'its function has no node in the tree');
    if (!writtenBeforeExport(decorator, owner)) return fn.node;
    if (!fn.parent || !EXPORT_TYPES.has(fn.parent.type)) {
      throw new UnplacedDecoratorError(decorator, 'its export has no node in the tree');
    }
    return fn.parent;
  }

  private parameterHost(decorator: Decorator, owner: ParameterDeclaration): EstreeNode {
    const parameter = this.find(owner.end, (entry) => entry.key === 'params');
    if (!parameter) {
      throw new UnplacedDecoratorError(decorator, 'its parameter has no node in the tree');
    }
    return parameter.node;
  }
}

function writtenBeforeExport(decorator: Decorator, owner: FunctionDeclaration): boolean {
  const exportKeyword = owner.modifiers?.find((m) => m.kind === SyntaxKind.ExportKeyword);
  return exportKeyword !== undefined && decorator.end <= exportKeyword.getStart();
}

function describeOwner(owner: Node): string {
  if (isVariableStatement(owner)) return 'a variable statement';
  return `a node of kind ${SyntaxKind[owner.kind]}`;
}
