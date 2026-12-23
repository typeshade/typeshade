import type { Node } from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { THIS_CAPTURE } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { closureUse, readsUse, type ClosureUse } from '../closures.js';
import { declaresFunction, localFunctionOf, type LocalFunctionNode } from './model.js';

function functionAt(at: Node): LocalFunctionNode | undefined {
  if (isArrowFunction(at) || isFunctionExpression(at)) return at;
  if (isFunctionDeclaration(at) || isVariableDeclaration(at)) return localFunctionOf(at);
  return undefined;
}

type CapturesOf = (param: Node) => readonly CaptureKey[];

class Reached {
  readonly keys: CaptureKey[] = [];
  private readonly seen = new Set<Node>();

  constructor(private readonly ofHanded: CapturesOf) {}

  take(at: Node): void {
    if (this.seen.has(at)) return;
    this.seen.add(at);
    const fn = functionAt(at);
    if (fn === undefined) this.ofHanded(at).forEach((k) => this.add(k));
    else this.takeUse(closureUse(fn, declaresFunction), isArrowFunction(fn));
  }

  takeUse(use: ClosureUse, takesThis: boolean): void {
    for (const c of use.captures) this.add(c.decl);
    if (use.usesThis && takesThis) this.add(THIS_CAPTURE);
    for (const g of use.calls) this.take(g);
  }

  private add(key: CaptureKey): void {
    if (this.keys.includes(key)) return;
    if (key === THIS_CAPTURE) this.keys.unshift(key);
    else this.keys.push(key);
  }
}

export function reachedCaptures(from: Node, ofHanded: CapturesOf = () => []): CaptureKey[] {
  const reached = new Reached(ofHanded);
  reached.take(from);
  return reached.keys;
}

export function capturesReachedByReads(
  site: Node,
  reads: readonly Node[],
  ofHanded: CapturesOf,
): CaptureKey[] {
  const reached = new Reached(ofHanded);
  reached.takeUse(readsUse(site, reads, declaresFunction), true);
  return reached.keys;
}
