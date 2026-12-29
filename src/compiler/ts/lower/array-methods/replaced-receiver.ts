import type { CallExpression, Expression, SourceFile } from 'typescript/ast';
import { isArrowFunction, isFunctionExpression } from 'typescript/ast/is';
import { isReplacedByItsIndex, isReplacedByRunning } from '../../object-share/replaced-by-index.js';
import { bare } from './capture-path.js';

const isWrittenFunction = (e: Expression): boolean =>
  isArrowFunction(bare(e)) || isFunctionExpression(bare(e));

export const isReplacedBeforeTheLoop = (
  call: CallExpression,
  receiver: Expression,
  sourceFile: SourceFile,
): boolean =>
  isReplacedByItsIndex(receiver, sourceFile) ||
  isReplacedByRunning(
    call.arguments.filter((a) => !isWrittenFunction(a)),
    receiver,
    sourceFile,
  );
