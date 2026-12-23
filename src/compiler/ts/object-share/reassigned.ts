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
import { Reader, eachOwn } from '../source-types.js';
import { holdsPlace, namedPlaces, type NamedPlace } from './named-places.js';
import { replacesPartOfArgument, replacesPartOfReceiver } from './replaces.js';
import { type Fn, stepsOf, accessorReceiver, eachRunBy } from './uses.js';
import { bare, writeTargets } from '../object-reference/places.js';
import { nodeRunTable } from '../source-file/run-state.js';

export interface ReassignedObject {
  readonly node: Node;
  readonly name: string;
  readonly array: string;
}

export function reassignedObjects(fn: Fn, sourceFile: SourceFile): ReassignedObject[] {
  const cached = REASSIGNED.get(fn);
  if (cached !== undefined) return cached;
  const out: ReassignedObject[] = [];
  REASSIGNED.set(fn, out);
  const body = fn.body;
  if (body === undefined) return out;
  const reader = new Reader(sourceFile);
  const placesOf = (e: Expression): readonly NamedPlace[] =>
    namedPlaces(e, reader, (x) => reader.isObject(x));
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
    const elements = placesOf(n.expression).map((p) => ({ ...p, steps: [...p.steps, undefined] }));
    const reaches = (e: Expression): boolean =>
      placesOf(e).some((p) => elements.some((element) => holdsPlace(p, element, false)));
    let replaced: Node | undefined;
    const scan = (m: Node, at: Node = m): void => {
      if (replaced !== undefined) return;
      const receiver = accessorReceiver(m, sourceFile);
      if (receiver !== undefined && reaches(receiver)) replaced = at;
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
        m.arguments.forEach((a, i) => {
          if (reaches(a) && replacesPartOfArgument(m, i, sourceFile)) replaced = at;
        });
        if (
          isPropertyAccessExpression(m.expression) &&
          reaches(m.expression.expression) &&
          replacesPartOfReceiver(m, sourceFile) &&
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
  return out;
}

const REASSIGNED = nodeRunTable<Fn, ReassignedObject[]>();
