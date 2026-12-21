import ts from 'typescript';
import type { EstreeNode, PlacedNode } from './estree.js';

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'TSDeclareFunction']);
const EXPORT_TYPES = new Set(['ExportNamedDeclaration', 'ExportDefaultDeclaration']);

export class UnplacedDecoratorError extends Error {
  readonly loc: { start: { line: number; column: number } };

  constructor(decorator: ts.Decorator, reason: string) {
    const sourceFile = decorator.getSourceFile();
    const at = sourceFile.getLineAndCharacterOfPosition(decorator.getStart());
    super(
      `@typeshade/prettier-plugin cannot place "${decorator.getText()}": ${reason}. ` +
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

  hostOf(decorator: ts.Decorator): EstreeNode {
    const owner = decorator.parent;
    if (ts.isFunctionDeclaration(owner)) return this.functionHost(decorator, owner);
    if (ts.isParameter(owner)) return this.parameterHost(decorator, owner);
    throw new UnplacedDecoratorError(decorator, `it is on ${describeOwner(owner)}`);
  }

  private find(end: number, accept: (entry: PlacedNode) => boolean): PlacedNode | undefined {
    return (this.byEnd.get(end) ?? []).find(accept);
  }

  private functionHost(decorator: ts.Decorator, owner: ts.FunctionDeclaration): EstreeNode {
    const fn = this.find(owner.end, (entry) => FUNCTION_TYPES.has(entry.node.type));
    if (!fn) throw new UnplacedDecoratorError(decorator, 'its function has no node in the tree');
    if (!writtenBeforeExport(decorator, owner)) return fn.node;
    if (!fn.parent || !EXPORT_TYPES.has(fn.parent.type)) {
      throw new UnplacedDecoratorError(decorator, 'its export has no node in the tree');
    }
    return fn.parent;
  }

  private parameterHost(decorator: ts.Decorator, owner: ts.ParameterDeclaration): EstreeNode {
    const parameter = this.find(owner.end, (entry) => entry.key === 'params');
    if (!parameter) {
      throw new UnplacedDecoratorError(decorator, 'its parameter has no node in the tree');
    }
    return parameter.node;
  }
}

function writtenBeforeExport(decorator: ts.Decorator, owner: ts.FunctionDeclaration): boolean {
  const exportKeyword = owner.modifiers?.find((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  return exportKeyword !== undefined && decorator.end <= exportKeyword.getStart();
}

function describeOwner(owner: ts.Node): string {
  if (ts.isVariableStatement(owner)) return 'a variable statement';
  return `a node of kind ${ts.SyntaxKind[owner.kind]}`;
}
