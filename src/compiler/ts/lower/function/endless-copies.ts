import type ts from 'typescript';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';

export const MOST_COPIES_IN_PROGRESS = 32;

export interface AskedCopy {
  readonly name: string;
  readonly shown: string;
  readonly handsFunctions: boolean;
  readonly node: ts.Node;
}

export class EndlessCopies {
  private readonly endless = new Set<string>();

  refuse(
    inProgress: readonly string[],
    { name, shown, handsFunctions, node }: AskedCopy,
    sourceFile: ts.SourceFile,
    diagnostics: TsCompilerDiagnostic[],
  ): boolean {
    const depth = inProgress.filter((one) => one === name).length;
    if (depth === 0) return false;
    if (depth >= MOST_COPIES_IN_PROGRESS) this.endless.add(name);
    if (!handsFunctions && !this.endless.has(name)) return false;
    const message = handsFunctions
      ? `"${shown}" calls itself, through the functions it is handed, with a function made ` +
        `anew for each call, so there is no last copy of it to compile. This is not supported yet ` +
        `(change 0163).`
      : `"${shown}" calls itself with new type arguments each time, so there is no last copy of ` +
        `it to compile. Call it with the type arguments it has, or with ones that repeat (Rule 8.9).`;
    const said = makeDiagnostic(sourceFile, node, message, TS_CODES.RECURSION);
    if (!diagnostics.some((d) => d.start === said.start && d.message === message))
      diagnostics.push(said);
    return true;
  }
}
