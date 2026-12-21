import type { AstPath, Doc, Printer } from 'prettier';
import { DECORATORS_KEY, decoratorsOf, type EstreeNode } from './estree.js';

const OWN_LINE_HOSTS = new Set(['ExportNamedDeclaration', 'ExportDefaultDeclaration']);
const FUNCTION_HOSTS = new Set(['FunctionDeclaration', 'TSDeclareFunction']);

export interface DocBuilders {
  hardline: Doc;
  join(separator: Doc, docs: Doc[]): Doc;
}

export type AddTrailingComment = (node: EstreeNode, comment: EstreeNode) => unknown;

interface CommentContext {
  comment: EstreeNode;
  enclosingNode?: EstreeNode;
  precedingNode?: EstreeNode;
}

type CommentHandler = (...args: unknown[]) => boolean;
type CommentPlacement = 'ownLine' | 'endOfLine' | 'remaining';

function contextOf(args: unknown[]): CommentContext {
  const first = args[0] as Partial<CommentContext> & EstreeNode;
  if (args.length === 1 && first.comment) return first as CommentContext;
  return { comment: first, enclosingNode: first.enclosingNode, precedingNode: first.precedingNode };
}

function onOwnLine(path: AstPath<EstreeNode>): boolean {
  const { node, parent } = path;
  if (OWN_LINE_HOSTS.has(node.type)) return true;
  return FUNCTION_HOSTS.has(node.type) && !(parent && OWN_LINE_HOSTS.has(parent.type));
}

export function createPrinter(
  base: Printer<EstreeNode>,
  builders: DocBuilders,
  addTrailingComment: AddTrailingComment,
): Printer<EstreeNode> {
  const handlers = (base.handleComments ?? {}) as Partial<Record<CommentPlacement, CommentHandler>>;
  const handler =
    (placement: CommentPlacement): CommentHandler =>
    (...args) => {
      const { comment, enclosingNode, precedingNode } = contextOf(args);
      const decorators = decoratorsOf(enclosingNode);
      if (precedingNode && decorators?.includes(precedingNode)) {
        addTrailingComment(precedingNode, comment);
        return true;
      }
      return handlers[placement]?.(...args) ?? false;
    };
  return {
    ...base,
    getVisitorKeys(node, nonTraversableKeys) {
      const keys = base.getVisitorKeys!(node, nonTraversableKeys);
      return decoratorsOf(node) && !keys.includes(DECORATORS_KEY)
        ? [...keys, DECORATORS_KEY]
        : keys;
    },
    handleComments: {
      ...base.handleComments,
      ownLine: handler('ownLine'),
      endOfLine: handler('endOfLine'),
      remaining: handler('remaining'),
    },
    print(path, options, print, args) {
      const printed = base.print(path, options, print, args);
      if (!decoratorsOf(path.node)) return printed;
      const decorators = path.map(print, DECORATORS_KEY as never);
      return onOwnLine(path)
        ? [builders.join(builders.hardline, decorators), builders.hardline, printed]
        : [builders.join(' ', decorators), ' ', printed];
    },
  };
}
