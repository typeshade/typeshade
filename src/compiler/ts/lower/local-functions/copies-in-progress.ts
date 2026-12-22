import type ts from 'typescript';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { pushDiag } from '../push-diag.js';

const MOST_COPIES_INSIDE_EACH_OTHER = 24;

const endlessSentence = (shown: string, cause: string): string =>
  `"${shown}" calls itself, ${cause} made anew for each call, so there is no last copy of it ` +
  `to compile. This is not supported yet (change 0163).`;

export interface CopyRequest {
  readonly name: string;
  readonly shown: string;
  readonly handsFunctions: boolean;
  readonly node: ts.Node;
  readonly sourceFile: ts.SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
}

export class CopiesInProgress {
  private readonly open: string[] = [];
  private readonly endless = new Set<string>();

  constructor(private readonly said: TsCompilerDiagnostic[]) {}

  refuses({ name, shown, handsFunctions, node, sourceFile, diagnostics }: CopyRequest): boolean {
    if (this.endless.has(name)) return true;
    const inside = this.open.filter((n) => n === name).length;
    if (handsFunctions) {
      if (inside === 0) return false;
      const text = endlessSentence(shown, 'through the functions it is handed, with a function');
      pushDiag(diagnostics, sourceFile, node, text, TS_CODES.RECURSION);
      return true;
    }
    if (inside < MOST_COPIES_INSIDE_EACH_OTHER) return false;
    this.endless.add(name);
    const text = endlessSentence(shown, 'with a type');
    pushDiag(this.said, sourceFile, node, text, TS_CODES.RECURSION);
    return true;
  }

  during(name: string, run: () => void): void {
    this.open.push(name);
    try {
      run();
    } finally {
      this.open.pop();
    }
  }
}
