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
import { thisOwnerOf } from '../this-owner.js';
import { declaresFunction } from './declares-function.js';
import { localGenericNamed } from './generic-alias.js';
import { localFunctionOf, type LocalFunctionNode } from './model.js';

function functionAt(at: Node): LocalFunctionNode | undefined {
  if (isArrowFunction(at) || isFunctionExpression(at)) return at;
  if (isFunctionDeclaration(at) || isVariableDeclaration(at)) {
    return localFunctionOf(at) ?? localGenericNamed(at);
  }
  return undefined;
}

type CapturesOf = (param: Node) => readonly CaptureKey[];

class Reached {
  readonly keys: CaptureKey[] = [];
  readonly seen = new Set<Node>();

  constructor(private readonly ofHanded: CapturesOf) {}

  take(at: Node): void {
    if (this.seen.has(at)) return;
    this.seen.add(at);
    const fn = functionAt(at);
    if (fn === undefined) this.ofHanded(at).forEach((k) => this.add(k));
    else this.takeUse(fn, closureUse(fn, declaresFunction));
  }

  takeUse(at: Node, use: ClosureUse): void {
    for (const c of use.captures) this.add(c.decl);
    const owner = use.usesThis ? thisOwnerOf(at) : undefined;
    if (owner !== undefined) this.add(owner);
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

export function functionsReached(from: Node): ReadonlySet<Node> {
  const reached = new Reached(() => []);
  reached.take(from);
  return reached.seen;
}

export function capturesReachedByReads(
  site: Node,
  reads: readonly Node[],
  ofHanded: CapturesOf,
): CaptureKey[] {
  const reached = new Reached(ofHanded);
  reached.takeUse(site, readsUse(site, reads, declaresFunction));
  return reached.keys;
}
