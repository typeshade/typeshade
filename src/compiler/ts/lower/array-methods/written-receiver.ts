// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression, SourceFile } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { writeRules, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { givenObject, isNewObject, returnsNewOrParameter } from '../../new-object.js';
import { functionsRunAsACallback } from '../../object-reference/held-functions.js';
import { bare, rootOf } from '../../object-reference/places.js';
import { canRunAhead } from '../hoist-order.js';
import { withoutHoists } from '../on-trial.js';
import { copiedObjectWrite } from '../statement/writable.js';
import type { Method } from './loop-function.js';
import { push } from './push.js';

const EVERY_ELEMENT = new Set<Method>(['forEach', 'reduce', 'map']);

export interface CallbackSite {
  readonly receiver: Expression;
  readonly callback: Expression;
  readonly init: Expression | undefined;
  readonly shown: string;
  readonly method: Method;
  readonly kernelArray: boolean;
}

export function writtenReceiver(
  captured: FuncDecl['params'],
  own: FuncDecl['params'],
  recv: Expr,
  site: CallbackSite,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly place: Expr | undefined } | undefined {
  const through = captured.find((p) => p.mode === 'inout');
  if (site.kernelArray && through !== undefined && !EVERY_ELEMENT.has(site.method))
    return push(
      diagnostics,
      sourceFile,
      site.callback,
      `The function "${site.shown}" is handed writes "${through.name}", and on a kernel ` +
        `function's array it runs for every element, where ECMAScript stops at the first that ` +
        `decides. Write "${through.name}" in a forEach or a for loop instead.`,
      TS_CODES.UNSUPPORTED,
    );
  const first = site.method === 'reduce' ? 1 : 0;
  const text = site.receiver.getText(sourceFile);
  const written = own.find((p) => p.mode === 'inout');
  if (written === undefined) return { place: undefined };
  const callback = site.callback.getText(sourceFile);
  const refuse = (why: string, repair = `Write a for loop that calls "${callback}".`): undefined =>
    push(
      diagnostics,
      sourceFile,
      site.callback,
      `"${callback}" writes its parameter "${written.name}", and ${why}, which "${site.shown}" ` +
        `does not support yet (change 0142, stage 2). ${repair}`,
      TS_CODES.UNSUPPORTED,
    );
  if (first === 1 && own[0]?.mode === 'inout') {
    if (site.init === undefined)
      return refuse(
        `with no start it starts from the first element of "${text}"`,
        `Write a for loop that writes that element itself.`,
      );
    if (!isNewObject(site.init, sourceFile))
      return refuse('the object it starts from may already have a name');
    if (!returnsItsAccumulator(site.callback))
      return refuse(
        `it may return another object that already has a name`,
        `Return "${own[0].name}" from "${callback}".`,
      );
  }
  if (!own.slice(first).some((p) => p.mode === 'inout')) return { place: undefined };
  if (site.kernelArray) return refuse(`"${text}" is an array of the host with no size`);
  if (isNewObject(site.receiver, sourceFile, recv.type)) {
    if (!canRunAhead(scope)) return refuse(`"${text}" is an array that no name holds`);
    return { place: scope.hoistVar('_arg', recv) };
  }
  const named = placeIn(site.receiver);
  if (named === undefined) return refuse(`"${text}" may be an array that already has a name`);
  const root = rootOf(named)?.name;
  const held = root === undefined ? undefined : scope.resolve(root.text);
  const rules = held === undefined ? undefined : writeRules(held);
  if (rules?.kind === 'param' && rules.reference !== true && rules.space !== 'storage')
    return push(
      diagnostics,
      sourceFile,
      site.callback,
      copiedObjectWrite(root!.text),
      TS_CODES.ASSIGN_TARGET,
    );
  const direct = named === bare(site.receiver);
  const place = withoutHoists(
    scope,
    () => scope.lower.lvalue(named, sourceFile, scope, diagnostics, true),
    () => !direct,
  );
  return place === undefined ? undefined : { place: direct ? recv : place };
}

function placeIn(receiver: Expression): Expression | undefined {
  const e = givenObject(receiver);
  return isPlace(e) ? e : undefined;
}

function isPlace(e: Expression): boolean {
  if (isParenthesizedExpression(e)) return isPlace(e.expression);
  if (isPropertyAccessExpression(e) || isElementAccessExpression(e)) return isPlace(e.expression);
  return isIdentifier(e) || e.kind === SyntaxKind.ThisKeyword;
}

function returnsItsAccumulator(callback: Expression): boolean {
  const written = functionsRunAsACallback(callback);
  return written.length > 0 && written.every((f) => returnsNewOrParameter(f, 0));
}
