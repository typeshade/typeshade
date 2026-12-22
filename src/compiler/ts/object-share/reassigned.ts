import ts from 'typescript';
import { methodWritesThis } from '../object-reference.js';
import { assignedBefore } from '../object-reference/assigned-before.js';
import type { Declared } from '../object-reference/origins.js';
import { objectWrites, takesThePlace } from '../object-reference/written.js';
import { Reader, eachOwn, loopsAround, within } from '../source-types.js';
import { type Fn, stepsOf, accessorReceiver, eachRunBy } from './uses.js';
import { bare, fileFunction, writeTargets, writesAnObject } from '../object-reference/places.js';

export interface ReassignedObject {
  readonly node: ts.Node;
  readonly name: string;
  readonly array?: string;
  readonly maybe?: true;
}

export function reassignedObjects(fn: Fn, sourceFile: ts.SourceFile): ReassignedObject[] {
  const cached = REASSIGNED.get(fn);
  if (cached !== undefined) return cached;
  const out: ReassignedObject[] = [];
  REASSIGNED.set(fn, out);
  const body = fn.body;
  if (body === undefined) return out;
  const reader = new Reader(sourceFile);
  const candidates: { name: string; declared: Declared; scope: ts.Node }[] = [];
  for (const p of fn.parameters) {
    if (ts.isIdentifier(p.name) && writesAnObject(p.type, sourceFile))
      candidates.push({ name: p.name.text, declared: p, scope: body });
  }
  eachOwn(body, (n) => {
    if (ts.isForOfStatement(n) && ts.isVariableDeclarationList(n.initializer)) {
      const d = n.initializer.declarations[0];
      if (d !== undefined && ts.isIdentifier(d.name) && reader.isObject(d.name))
        candidates.push({ name: d.name.text, declared: d, scope: n.statement });
    }
  });
  const rootNameOf = (e: ts.Expression): string | undefined => {
    let at = bare(e);
    while (ts.isPropertyAccessExpression(at) || ts.isElementAccessExpression(at))
      at = bare(at.expression);
    if (at.kind === ts.SyntaxKind.ThisKeyword) return 'this';
    return ts.isIdentifier(at) ? at.text : undefined;
  };
  eachOwn(body, (n) => {
    if (!ts.isForOfStatement(n) || !ts.isVariableDeclarationList(n.initializer)) return;
    const d = n.initializer.declarations[0];
    const array = rootNameOf(n.expression);
    if (d === undefined || !ts.isIdentifier(d.name) || array === undefined) return;
    const objects = reader.isObject(d.name);
    const path = stepsOf(n.expression);
    let replaced: ts.Node | undefined;
    const scan = (m: ts.Node, at: ts.Node = m): void => {
      if (replaced !== undefined) return;
      const receiver = accessorReceiver(m, sourceFile);
      if (receiver !== undefined && rootNameOf(receiver) === array) replaced = at;
      if (at === m) eachRunBy(m, reader, (u) => scan(u, m));
      if (ts.isBinaryExpression(m) && m.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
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
      if (ts.isCallExpression(m)) {
        const callee = fileFunction(m, sourceFile);
        m.arguments.forEach((a, i) => {
          const q = callee?.parameters[i];
          if (q !== undefined && takesThePlace(q, sourceFile) && rootNameOf(a) === array)
            replaced = at;
        });
        if (
          ts.isPropertyAccessExpression(m.expression) &&
          rootNameOf(m.expression.expression) === array &&
          methodWritesThis(m.expression.name.text, sourceFile) &&
          (objects || path.length > 0)
        )
          replaced = at;
      }
      if (at === m) ts.forEachChild(m, (c) => scan(c));
    };
    scan(n.statement);
    if (replaced !== undefined)
      out.push({ node: replaced, name: d.name.text, array: n.expression.getText(sourceFile) });
  });
  for (const { name, declared, scope } of candidates) {
    const w = objectWrites(name, declared, scope, sourceFile);
    const reachesFirst = w.members.some((m) =>
      m.reads.some((read) => !assignedBefore(read, w.wholeTargets, scope)),
    );
    for (const whole of w.wholeAt) {
      const before = w.members.some(
        ({ at }) =>
          at.getStart() < whole.getStart() ||
          loopsAround(whole, scope).some((loop) => within(at, loop)),
      );
      if (before) out.push({ node: whole, name });
      else if (reachesFirst) out.push({ node: whole, name, maybe: true });
    }
  }
  return out;
}

const REASSIGNED = new WeakMap<Fn, ReassignedObject[]>();
