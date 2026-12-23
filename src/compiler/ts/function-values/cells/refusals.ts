// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { markValueRefusals } from '../value-refusals.js';

export const CELL_BYTES = 4096;

const DEVIATION = '(change 0162, deviation D5: the cell of a by-reference capture)';

function refusal(sourceFile: SourceFile, at: Node, text: string): TsCompilerDiagnostic {
  const out = makeDiagnostic(sourceFile, at, text, TS_CODES.UNSUPPORTED);
  markValueRefusals([out]);
  return out;
}

export const notOneObject = (
  sourceFile: SourceFile,
  at: Node,
  shown: string,
  name: string,
  why: string,
): TsCompilerDiagnostic =>
  refusal(
    sourceFile,
    at,
    `"${shown}" is a function value, and it reads "${name}", which changes or may change after ` +
      `the value exists, so the value must hold that same variable or object, and ${why}. That ` +
      `is not supported yet ${DEVIATION}. Pass "${name}" as an argument, or call "${shown}" ` +
      `where its value is needed.`,
  );

export const unbounded = (sourceFile: SourceFile, at: Node): TsCompilerDiagnostic =>
  refusal(
    sourceFile,
    at,
    'This function value holds a variable in a cell, and a loop (or a function that a loop ' +
      'calls) creates cells without a count the compiler knows: that is not supported yet ' +
      `${DEVIATION}. Create the function value outside the loop, or pass the variable as an ` +
      'argument.',
  );

export const tooLarge = (sourceFile: SourceFile, at: Node, bytes: number): TsCompilerDiagnostic =>
  refusal(
    sourceFile,
    at,
    `This function value holds a variable in a cell, and the cells of one invocation would take ` +
      `${String(bytes)} bytes, above the ${String(CELL_BYTES)} the compiler gives them: that is ` +
      `not supported yet ${DEVIATION}. Create fewer function values, or pass the variable as an ` +
      'argument.',
  );

export const twoWays = (sourceFile: SourceFile, at: Node, callee: string): TsCompilerDiagnostic =>
  refusal(
    sourceFile,
    at,
    `A function value holds a variable or an object in a cell, and a call passes it to "${callee}" ` +
      `while code that "${callee}" runs reads or writes the cell: one object reached two ways in ` +
      `one call is not supported yet ${DEVIATION}. Read what the call needs from it before the ` +
      'call, and pass that value.',
  );
