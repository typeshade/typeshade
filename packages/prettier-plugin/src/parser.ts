import type { Decorator } from 'typescript/ast';
import type { Parser, ParserOptions } from 'prettier';
import { blankDecorators, blankOut, takenDecorators } from './taken-decorators.js';
import { DECORATORS_KEY, placedNodes, type EstreeNode, type EstreeProgram } from './estree.js';
import { HostIndex, UnplacedDecoratorError } from './hosts.js';
import { strayDecorator } from './stray-decorators.js';

export const AST_FORMAT = 'typeshade-estree';
export const STOCK_PARSER = 'typescript';

export class RangeFormatError extends Error {
  constructor() {
    super(
      '@typeshade/prettier-plugin formats a whole file, not a range: ' +
        'remove rangeStart and rangeEnd, and format the file.',
    );
    this.name = 'RangeFormatError';
  }
}

type BaseParser = Parser<EstreeNode>;

function parseDecorator(
  base: BaseParser,
  text: string,
  decorator: Decorator,
  options: ParserOptions<EstreeNode>,
): { node: EstreeNode; comments: EstreeNode[] } {
  const at = decorator.getStart();
  const end = decorator.end;
  const wrapped = blankOut(text.slice(0, at), 0, at) + '(' + text.slice(at + 1, end) + ')';
  const program = base.parse(wrapped, options) as EstreeProgram;
  const statement = program.body[0];
  const expression =
    statement?.type === 'ExpressionStatement' ? statement['expression'] : undefined;
  if (program.body.length !== 1 || expression === undefined) {
    throw new UnplacedDecoratorError(decorator, 'its expression does not parse alone');
  }
  return {
    node: { type: 'Decorator', expression, range: [at, end] },
    comments: program.comments ?? [],
  };
}

function attach(host: EstreeNode, decorator: EstreeNode): void {
  const list = (host[DECORATORS_KEY] as EstreeNode[] | undefined) ?? [];
  list.push(decorator);
  host[DECORATORS_KEY] = list;
  host.range = [Math.min(host.range[0], decorator.range[0]), host.range[1]];
}

function formatsRange(text: string, options: ParserOptions<EstreeNode>): boolean {
  if (options.rangeStart > 0) return true;
  return !options.insertPragma && options.rangeEnd < text.length;
}

export function createParser(base: BaseParser): Parser<EstreeNode> {
  return {
    ...base,
    astFormat: AST_FORMAT,
    parse(text, options) {
      if (formatsRange(text, options)) throw new RangeFormatError();
      options.parser = STOCK_PARSER;
      const decorators = takenDecorators(text);
      const parsed = (source: string): EstreeProgram => {
        try {
          return base.parse(source, options) as EstreeProgram;
        } catch (error) {
          const stray = strayDecorator(text, decorators);
          if (stray === undefined) throw error;
          throw new UnplacedDecoratorError(stray, 'TypeScript parses no decorator there');
        }
      };
      if (decorators.length === 0) return parsed(text);
      const program = parsed(blankDecorators(text, decorators));
      const hosts = new HostIndex(placedNodes(program));
      const comments = [...(program.comments ?? [])];
      const placed = decorators.map((decorator) => {
        const host = hosts.hostOf(decorator);
        const parsed = parseDecorator(base, text, decorator, options);
        comments.push(...parsed.comments);
        return { host, node: parsed.node };
      });
      for (const { host, node } of placed) attach(host, node);
      program.comments = comments.sort((a, b) => a.range[0] - b.range[0]);
      return program;
    },
  };
}
