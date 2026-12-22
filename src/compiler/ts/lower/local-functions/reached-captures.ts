import ts from 'typescript';
import { THIS_CAPTURE } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { closureUse } from '../closures.js';
import { declaresFunction, localFunctionOf, type LocalFunctionNode } from './model.js';

function functionAt(at: ts.Node): LocalFunctionNode | undefined {
  if (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) return at;
  if (ts.isFunctionDeclaration(at) || ts.isVariableDeclaration(at)) return localFunctionOf(at);
  return undefined;
}

export function reachedCaptures(
  from: ts.Node,
  ofHanded: (param: ts.Node) => readonly CaptureKey[] = () => [],
): CaptureKey[] {
  const out: CaptureKey[] = [];
  const add = (k: CaptureKey): void => {
    if (out.includes(k)) return;
    if (k === THIS_CAPTURE) out.unshift(k);
    else out.push(k);
  };
  const seen = new Set<ts.Node>();
  const take = (at: ts.Node): void => {
    if (seen.has(at)) return;
    seen.add(at);
    const fn = functionAt(at);
    if (fn === undefined) {
      ofHanded(at).forEach(add);
      return;
    }
    const use = closureUse(fn, declaresFunction);
    for (const c of use.captures) add(c.decl);
    if (use.usesThis && ts.isArrowFunction(fn)) add(THIS_CAPTURE);
    for (const g of use.calls) take(g);
  };
  take(from);
  return out;
}
