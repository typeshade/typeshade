import type { ElementAccessExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isElementAccessExpression, isPropertyAccessExpression } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { optionalInner, valueOf } from '../../optional.js';
import { skipParens } from '../../narrowing/paths.js';
import { asksOf, mayTakeAbsent, type Asks } from './asks.js';
import { staleField } from './operands.js';

type Link = PropertyAccessExpression | ElementAccessExpression;

const absentOnlyByClearing = new WeakSet<Expr>();

export interface ChainReceiver {
  readonly obj: Expr;
  readonly answer: (chain: Expr) => Expr;
}

function isInnerLink(node: Link): boolean {
  const up = node.parent;
  return (
    (isPropertyAccessExpression(up) || isElementAccessExpression(up)) &&
    skipParens(up.expression) === node
  );
}

function asksOfChain(node: Link, sourceFile: SourceFile, scope: LoweringScope): Asks {
  if (!mayTakeAbsent(node, sourceFile)) return 'no';
  const asks = asksOf(node);
  return asks === 'handed on' && !scope.canHoist() ? 'no' : asks;
}

export function chainReceiver(
  read: Expr,
  node: Link,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ChainReceiver {
  const asks = asksOfChain(node, sourceFile, scope);
  const cleared = asks === 'no' ? undefined : staleField(read, node.expression, sourceFile);
  if (cleared === undefined && !absentOnlyByClearing.has(read))
    return { obj: read, answer: (chain) => chain };
  return {
    obj: cleared ?? read,
    answer: (chain) => {
      if (asks === 'handed on' && !isInnerLink(node))
        return valueOf(scope.hoistTemp('_opt', chain, node), optionalInner(chain.type)!);
      absentOnlyByClearing.add(chain);
      return chain;
    },
  };
}
