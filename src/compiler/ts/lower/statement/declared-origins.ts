import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { kindlessSource } from '../../abstract-const.js';
import type { Binding, LoweringScope } from '../../context.js';
import {
  isIntegerQuotient,
  kindlessOrigin,
  markKindlessBinding,
  markQuotientBinding,
  markReadingsBinding,
  pendingKindlessRefusal,
} from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';

export function markDeclaredOrigins(
  bound: Binding,
  init: Expr,
  written: Expression,
  typed: boolean,
  isConst: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
): void {
  const refusedQuotient = isIntegerQuotient(init) || pendingKindlessRefusal(init) === 'quotient';
  if (refusedQuotient) markQuotientBinding(bound);
  if (pendingKindlessRefusal(init) === undefined && !typed) {
    markReadingsBinding(bound, init, (n) => scope.resolveIr(n));
  }
  if (
    !typed &&
    !refusedQuotient &&
    (kindlessOrigin(init, (n) => scope.resolveIr(n), sourceFile) === 'kindless' ||
      (kindlessOrigin(init, (n) => scope.resolveIr(n), sourceFile) !== 'written' &&
        kindlessSource(written)))
  ) {
    markKindlessBinding(
      bound,
      `${isConst ? 'const' : 'let'} ${bound.name}: ${typeKey(bound.type)} = ` +
        written.getText(sourceFile).replace(/\s+/g, ' '),
    );
  }
}
