import type { AstPath, Doc, Printer } from 'prettier';
import { DECORATORS_KEY, decoratorsOf, type EstreeNode } from './estree.js';

const OWN_LINE_HOSTS = new Set(['ExportNamedDeclaration', 'ExportDefaultDeclaration']);
const FUNCTION_HOSTS = new Set(['FunctionDeclaration', 'TSDeclareFunction']);
const LINE_COMMENTS = new Set(['Line', 'CommentLine']);

export interface DocBuilders {
  hardline: Doc;
  join(separator: Doc, docs: Doc[]): Doc;
}

export type AddTrailingComment = (node: EstreeNode, comment: EstreeNode) => unknown;

interface CommentContext {
  comment: EstreeNode;
  enclosingNode?: EstreeNode | undefined;
  precedingNode?: EstreeNode | undefined;
}

type CommentHandler = (context: CommentContext, ...rest: unknown[]) => boolean;
type CommentPlacement = 'ownLine' | 'endOfLine' | 'remaining';

function onOwnLine(path: AstPath<EstreeNode>): boolean {
  const { node, parent } = path;
  if (OWN_LINE_HOSTS.has(node.type)) return true;
  return FUNCTION_HOSTS.has(node.type) && !(parent && OWN_LINE_HOSTS.has(parent.type));
}

function endsWithLineBreak(decorators: readonly EstreeNode[], text: string): boolean {
  const last = decorators[decorators.length - 1];
  const comments = (last?.['comments'] as EstreeNode[] | undefined) ?? [];
  return comments.some(
    (comment) =>
      comment['trailing'] === true &&
      (LINE_COMMENTS.has(comment.type) ||
        text.slice(last!.range[1], comment.range[0]).includes('\n')),
  );
}

function hasIgnoreComment(node: EstreeNode): boolean {
  const comments = (node['comments'] as EstreeNode[] | undefined) ?? [];
  return comments.some(
    (comment) =>
      comment['leading'] === true && String(comment['value']).trim() === 'prettier-ignore',
  );
}

export function createPrinter(
  base: Printer<EstreeNode>,
  builders: DocBuilders,
  addTrailingComment: AddTrailingComment,
): Printer<EstreeNode> {
  const handlers = (base.handleComments ?? {}) as Partial<Record<CommentPlacement, CommentHandler>>;
  const handler =
    (placement: CommentPlacement): CommentHandler =>
    (context, ...rest) => {
      const { comment, enclosingNode, precedingNode } = context;
      if (precedingNode && decoratorsOf(enclosingNode)?.includes(precedingNode)) {
        addTrailingComment(precedingNode, comment);
        return true;
      }
      return handlers[placement]?.(context, ...rest) ?? false;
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
      const decorators = decoratorsOf(path.node);
      const ignored = base.hasPrettierIgnore?.(path) ?? hasIgnoreComment(path.node);
      if (!decorators || ignored) return printed;
      const docs = path.map(print, DECORATORS_KEY as never);
      if (onOwnLine(path))
        return [builders.join(builders.hardline, docs), builders.hardline, printed];
      const separator = endsWithLineBreak(decorators, options.originalText)
        ? builders.hardline
        : ' ';
      return [builders.join(' ', docs), separator, printed];
    },
  };
}
