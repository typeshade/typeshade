import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isForOfStatement,
  isIdentifier,
  isPropertyAccessExpression,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { methodWritesThis } from '../object-reference.js';
import { objectWrites, takesThePlace } from '../object-reference/written.js';
import { Reader, eachOwn, loopsAround, within } from '../source-types.js';
import { type Fn, stepsOf, accessorReceiver, eachRunBy } from './uses.js';
import { bare, fileFunction, writeTargets, writesAnObject } from '../object-reference/places.js';

export interface ReassignedObject {
  readonly node: Node;
  readonly name: string;
  readonly array?: string;
}

export function reassignedObjects(fn: Fn, sourceFile: SourceFile): ReassignedObject[] {
  const cached = REASSIGNED.get(fn);
  if (cached !== undefined) return cached;
  const out: ReassignedObject[] = [];
  REASSIGNED.set(fn, out);
  const body = fn.body;
  if (body === undefined) return out;
  const reader = new Reader(sourceFile);
  const candidates: { name: string; scope: Node }[] = [];
  for (const p of fn.parameters) {
    if (isIdentifier(p.name) && writesAnObject(p.type, sourceFile))
      candidates.push({ name: p.name.text, scope: body });
  }
  eachOwn(body, (n) => {
    if (isForOfStatement(n) && isVariableDeclarationList(n.initializer)) {
      const d = n.initializer.declarations[0];
      if (d !== undefined && isIdentifier(d.name) && reader.isObject(d.name))
        candidates.push({ name: d.name.text, scope: n.statement });
    }
  });
  const rootNameOf = (e: Expression): string | undefined => {
    let at = bare(e);
    while (isPropertyAccessExpression(at) || isElementAccessExpression(at))
      at = bare(at.expression);
    if (at.kind === SyntaxKind.ThisKeyword) return 'this';
    return isIdentifier(at) ? at.text : undefined;
  };
  eachOwn(body, (n) => {
    if (!isForOfStatement(n) || !isVariableDeclarationList(n.initializer)) return;
    const d = n.initializer.declarations[0];
    const array = rootNameOf(n.expression);
    if (d === undefined || !isIdentifier(d.name) || array === undefined) return;
    const objects = reader.isObject(d.name);
    const path = stepsOf(n.expression);
    let replaced: Node | undefined;
    const scan = (m: Node, at: Node = m): void => {
      if (replaced !== undefined) return;
      const receiver = accessorReceiver(m, sourceFile);
      if (receiver !== undefined && rootNameOf(receiver) === array) replaced = at;
      if (at === m) eachRunBy(m, reader, (u) => scan(u, m));
      if (isBinaryExpression(m) && m.operatorToken.kind === SyntaxKind.EqualsToken) {
        for (const target of writeTargets(m)) {
          if (rootNameOf(target) !== array) continue;
          const steps = stepsOf(target);
          const holder =
            steps.length <= path.length &&
            steps.every(
              (step, k) => step === undefined || path[k] === undefined || step === path[k],
            );
          const element = objects && steps.length === path.length + 1;
          if (holder || element) replaced = at;
        }
      }
      if (isCallExpression(m)) {
        const callee = fileFunction(m, sourceFile);
        m.arguments.forEach((a, i) => {
          const q = callee?.parameters[i];
          if (q !== undefined && takesThePlace(q, sourceFile) && rootNameOf(a) === array)
            replaced = at;
        });
        if (
          isPropertyAccessExpression(m.expression) &&
          rootNameOf(m.expression.expression) === array &&
          methodWritesThis(m.expression.name.text, sourceFile) &&
          (objects || path.length > 0)
        )
          replaced = at;
      }
      if (at === m) m.forEachChild((c) => scan(c));
    };
    scan(n.statement);
    if (replaced !== undefined)
      out.push({ node: replaced, name: d.name.text, array: n.expression.getText(sourceFile) });
  });
  for (const { name, scope } of candidates) {
    const w = objectWrites(name, scope, sourceFile);
    for (const whole of w.wholeAt) {
      const before = w.memberAt.some(
        (m) =>
          m.getStart() < whole.getStart() ||
          loopsAround(whole, scope).some((loop) => within(m, loop)),
      );
      if (before) out.push({ node: whole, name });
    }
  }
  return out;
}

const REASSIGNED = new WeakMap<Fn, ReassignedObject[]>();
