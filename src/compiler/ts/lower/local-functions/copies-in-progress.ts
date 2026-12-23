import type { Node, SourceFile } from 'typescript/ast';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { pushDiag } from '../push-diag.js';

const MOST_COPIES_INSIDE_EACH_OTHER = 24;

const endlessSentence = (shown: string, cause: string): string =>
  `"${shown}" calls itself, ${cause} made anew for each call, so there is no last copy of it ` +
  `to compile. This is not supported yet (change 0163).`;

export const endlessCopySentence = (shown: string): string =>
  endlessSentence(shown, 'through the functions it is handed, with a function');

export interface CopyRequest {
  readonly name: string;
  readonly written: Node;
  readonly shown: string;
  readonly handsFunctions: boolean;
  readonly node: Node;
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
}

export class CopiesInProgress {
  private readonly open: { readonly name: string; readonly written: Node }[] = [];
  private readonly endless = new Set<Node>();

  constructor(private readonly said: TsCompilerDiagnostic[]) {}

  refuses(asked: CopyRequest): boolean {
    const { name, written, shown, handsFunctions, node, sourceFile, diagnostics } = asked;
    if (this.endless.has(written)) return true;
    if (handsFunctions) {
      if (!this.open.some((o) => o.name === name)) return false;
      const text = endlessCopySentence(shown);
      pushDiag(diagnostics, sourceFile, node, text, TS_CODES.RECURSION);
      return true;
    }
    if (this.open.filter((o) => o.written === written).length < MOST_COPIES_INSIDE_EACH_OTHER)
      return false;
    this.endless.add(written);
    const text = endlessSentence(shown, 'with a type');
    pushDiag(this.said, sourceFile, node, text, TS_CODES.RECURSION);
    return true;
  }

  during(name: string, written: Node, run: () => void): void {
    this.open.push({ name, written });
    try {
      run();
    } finally {
      this.open.pop();
    }
  }
}
