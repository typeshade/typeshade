import { asOneUnit } from '../sequence/moved.js';
import {
  counterNamed,
  counterShown,
  headerText,
  lowerHeaderClause,
  openFor,
  startAhead,
  isHeaderCounter,
  lowerHeaderCounter,
} from './control/for-header.js';
import { markUntypedCounter } from './control/untyped-counter.js';
// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { isOpenCounter, noteOpenCounter } from '../use-inference.js';
import { peek } from './peek.js';
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  ForStatement,
  Identifier,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import { isBinaryExpression, isIdentifier, isVariableDeclarationList } from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { boolT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { analyzeCountedFor, type CountedLoop, boundWrittenIn } from '../loop-bound/counted-for.js';
import { refusedFloatHeader } from '../loop-bound/float-header.js';
import { openLoopError } from '../loop-bound/open-loop.js';
import { storesCounter } from './control/stores-counter.js';
import { isIntegerLiteralTree } from '../lit-coerce.js';
import { withSpan } from '../span.js';
import { TS_CODES } from '../codes.js';
import { unknownNameAlreadyReported } from '../refused-names.js';
import { optionalConditionSentence } from './optional-values.js';
import { pushDiag } from './push-diag.js';
import { mathDeclarationOf } from '../math-binding.js';
import { declaresFunction } from './local-functions/declares-function.js';
import { lowerBody } from './control/body.js';
import { lowerLoopTest, testedInBody, type LoopTest } from './loop-test.js';
import { lowerUpdate } from './control/for-update.js';
import { bodyHasExit } from './control/while.js';
import { countedFact } from './control/for-of.js';

export function lowerFor(
  node: ForStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  const errors = errorCount(diagnostics);
  const loop = lowerForLoop(node, sourceFile, scope, diagnostics);
  if (
    loop === undefined &&
    errorCount(diagnostics) === errors &&
    !readsARefusedName(node, sourceFile, scope, diagnostics)
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'for loop could not be lowered, and no other diagnostic says why. It is refused rather ' +
        'than left out of the module; report it as a compiler bug.',
      TS_CODES.UNSUPPORTED,
    );
  }
  return loop;
}

function errorCount(diagnostics: readonly TsCompilerDiagnostic[]): number {
  return diagnostics.filter((d) => d.category === 'error').length;
}

function readsARefusedName(
  node: ForStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  const refused = (n: Identifier): boolean =>
    scope.declarationRefused(n.text) ||
    unknownNameAlreadyReported(n, n.text, sourceFile, diagnostics);
  const reads = (n: Node): boolean =>
    (isIdentifier(n) && refused(n)) || n.forEachChild((c) => reads(c) || undefined) === true;
  return [node.initializer, node.condition, node.incrementor].some((h) => h && reads(h));
}

function commaClauses(e: Expression): Expression[] {
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.CommaToken) {
    return [...commaClauses(e.left), ...commaClauses(e.right)];
  }
  return [e];
}

function lowerForLoop(
  node: ForStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | Stmt[] | undefined {
  scope.push();
  scope.enterLoop();
  try {
    const pre: Stmt[] = [];
    let counter: (Stmt & { s: 'var' }) | undefined;
    let writtenCounter: VariableDeclaration | undefined;
    const init = node.initializer;
    if (init !== undefined && isVariableDeclarationList(init)) {
      const isLet = (init.flags & NodeFlags.Let) !== 0;
      const single = init.declarations.length === 1;
      for (const decl of init.declarations) {
        const mark = single ? undefined : scope.hoistMark();
        let lowered: Stmt[];
        if (
          single &&
          isLet &&
          decl.type === undefined &&
          decl.initializer !== undefined &&
          isIntegerLiteralTree(decl.initializer)
        ) {
          writtenCounter = decl;
        }
        const givesNoStatement =
          declaresFunction(decl) ||
          mathDeclarationOf(decl, sourceFile) !== undefined ||
          (decl.initializer !== undefined &&
            ((): boolean => {
              const t = peek(decl.initializer!, sourceFile, scope)?.type;
              return t !== undefined && (t.kind === 'struct' || t.kind === 'array');
            })());
        if (
          isLet &&
          !givesNoStatement &&
          isHeaderCounter(decl, sourceFile) &&
          !isOpenCounter(sourceFile, decl)
        ) {
          const one = lowerHeaderCounter(node, decl, sourceFile, scope, diagnostics);
          if (!one) return undefined;
          withSpan(one, sourceFile, single ? init : decl);
          lowered = [one];
          if (single && typeKey(one.type) !== 'f64') counter = one;
        } else {
          const before = diagnostics.length;
          const list = scope.lower.declarationList(
            init,
            single ? init : decl,
            sourceFile,
            scope,
            diagnostics,
            [decl],
          );
          if (list === undefined && (givesNoStatement ? diagnostics.length > before : true))
            return undefined;
          lowered = list === undefined ? [] : Array.isArray(list) ? list : [list];
        }
        markUntypedCounter(decl, scope);
        const hoisted = mark === undefined ? [] : scope.takeHoisted(mark);
        pre.push(...asOneUnit(hoisted, lowered));
      }
    } else if (init !== undefined) {
      const clauses = commaClauses(init);
      for (const clause of clauses) {
        const one = lowerHeaderClause(clause, clauses.length > 1, sourceFile, scope, diagnostics);
        if (one === undefined) return undefined;
        pre.push(...one);
      }
    }
    let cond: Expr = { op: 'lit', type: boolT, value: true };
    let test: LoopTest = { cond, setup: [] };
    if (node.condition !== undefined) {
      const optional = optionalConditionSentence(node.condition, scope, sourceFile);
      if (optional !== undefined) {
        pushDiag(diagnostics, sourceFile, node.condition, optional, TS_CODES.TYPE_MISMATCH);
        return undefined;
      }
      const tried = lowerLoopTest(scope, () =>
        scope.lower.expression(node.condition!, sourceFile, scope, diagnostics),
      );
      if (!tried) return undefined;
      test = tried;
      const lowered = tried.cond;
      if (typeKey(lowered.type) !== 'bool') {
        pushDiag(
          diagnostics,
          sourceFile,
          node.condition,
          `for condition must be bool, got ${authorTypeText(lowered.type)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      cond = lowered;
    }
    const clauses = node.incrementor === undefined ? [] : commaClauses(node.incrementor);
    let update: Stmt[] | undefined;
    let counted: CountedLoop | undefined;
    if (counter !== undefined && node.condition !== undefined && clauses.length === 1) {
      const shown = counterShown(node);
      const scratch: TsCompilerDiagnostic[] = [...diagnostics];
      const mark = scope.hoistMark();
      const step = scope.withHoisting(true, () =>
        lowerUpdate(clauses[0]!, sourceFile, scope, scratch, shown),
      );
      const holds = scope.takeHoisted(mark).length > 0;
      const aside = scratch.slice(diagnostics.length);
      const own = aside.filter((d) => d.category === 'error' && d.code !== TS_CODES.LOOP_INDUCTION);
      if (own.length > 0) {
        if (writtenCounter !== undefined) noteOpenCounter(sourceFile, writtenCounter);
        diagnostics.push(...aside);
        return undefined;
      }
      if (step !== undefined && !holds && !aside.some((d) => d.category === 'error')) {
        withSpan(step, sourceFile, node.incrementor!);
        const verdict = analyzeCountedFor(counter, cond, step, scope);
        if (!verdict.ok && verdict.endless) {
          pushDiag(diagnostics, sourceFile, node, verdict.message, verdict.code);
          return undefined;
        }
        if (verdict.ok) counted = verdict.loop;
        diagnostics.push(...aside);
        update = [step];
      }
    }
    if (update === undefined) {
      update = [];
      for (const clause of clauses) {
        const one = lowerHeaderClause(clause, true, sourceFile, scope, diagnostics);
        if (one === undefined) return undefined;
        update.push(...one);
      }
    }
    if (counted === undefined) {
      const hasExit = bodyHasExit(node.statement);
      const writtenInBody = (name: string): boolean =>
        counterNamed(node, name) === undefined ||
        storesCounter(node.statement, counterNamed(node, name)!);
      const err =
        openLoopError(cond, scope, hasExit, `for (${headerText(node, sourceFile)})`) ??
        (hasExit ? undefined : refusedFloatHeader(pre, cond, update, scope, writtenInBody));
      if (err) {
        pushDiag(diagnostics, sourceFile, node, err.message, err.code);
        return undefined;
      }
    }
    const body = lowerBody(node.statement, sourceFile, scope, diagnostics);
    const tested = testedInBody(test, body, node.condition ?? node, sourceFile);
    if (test.setup.length > 0) counted = undefined;
    if (counted !== undefined && boundWrittenIn(cond, counter!.name, scope, body) === undefined) {
      const { ahead, init } = startAhead(counter!, scope);
      return [
        ...pre.filter((s) => s !== counter),
        ...ahead,
        { s: 'for', init, cond, update: update[0]!, body, counted: countedFact(counted) },
      ];
    }
    if (writtenCounter !== undefined) noteOpenCounter(sourceFile, writtenCounter);
    return openFor(pre, tested.cond, update, tested.body, scope);
  } finally {
    scope.exitLoop();
    scope.pop();
  }
}
