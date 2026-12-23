import type { Expression } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { isKindlessBitwise } from '../lit-coerce.js';
import { holdingNamedReads } from '../named-read.js';
import { retargetChoiceArm } from '../numeric.js';

export function lacksDeclaredKind(peer: Expr): boolean {
  if (isKindlessBitwise(peer)) return true;
  return (
    peer.op === 'select' && (lacksDeclaredKind(peer.ifTrue) || lacksDeclaredKind(peer.ifFalse))
  );
}

export function besidePeer<T>(peer: Expr, retarget: () => T): T {
  return lacksDeclaredKind(peer) ? holdingNamedReads(retarget) : retarget();
}

export function retargetArmsTogether(
  ifTrue: Expr,
  ifFalse: Expr,
  nodes: { readonly whenTrue: Expression; readonly whenFalse: Expression },
  first: 'whenTrue' | 'whenFalse',
): readonly [Expr, Expr] {
  const arm = (e: Expr, node: Expression, peer: Expr): Expr =>
    besidePeer(peer, () => retargetChoiceArm(e, node, peer.type));
  if (first === 'whenTrue') {
    const t = arm(ifTrue, nodes.whenTrue, ifFalse);
    return [t, arm(ifFalse, nodes.whenFalse, t)];
  }
  const f = arm(ifFalse, nodes.whenFalse, ifTrue);
  return [arm(ifTrue, nodes.whenTrue, f), f];
}
