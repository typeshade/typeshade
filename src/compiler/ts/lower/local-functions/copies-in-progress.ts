import type { Node, SignatureDeclaration, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { currentTypeArguments } from '../../generics.js';
import { holdsLiteralOfOwnCopy } from '../../object-classes/registry.js';
import { pushDiag } from '../push-diag.js';
import { TypeGrowth, typeLevelsNow } from './type-growth.js';

const MOST_COPIES_INSIDE_EACH_OTHER = 24;

const endlessSentence = (shown: string, cause: string): string =>
  `"${shown}" calls itself, ${cause} made anew for each call, so there is no last copy of it ` +
  `to compile. This is not supported yet (change 0163).`;

const endlessCopySentence = (shown: string): string =>
  endlessSentence(shown, 'through the functions it is handed, with a function');

const endlessLiteralSentence = (shown: string): string =>
  `${endlessSentence(shown, 'with a type that holds an object literal')} Give the literal an ` +
  `interface as its written type: const o: M = { … }.`;

const growingTypeSentence = (shown: string): string =>
  `"${shown}" calls itself with new type arguments each time, so there is no last copy of it ` +
  `to compile. Call it with the type arguments it has, or with ones that repeat (Rule 8.9).`;

function typeArgumentsOf(written: SignatureDeclaration): ShaderType[] {
  const bound = currentTypeArguments();
  return (written.typeParameters ?? []).flatMap((p) => bound?.get(p.name.text) ?? []);
}

export interface AskedCopy {
  readonly name: string;
  readonly written: SignatureDeclaration;
  readonly shown: string;
  readonly local?: true;
}

interface OpenCopy extends AskedCopy {
  readonly levels: number;
}

export class CopiesInProgress {
  private readonly open: OpenCopy[] = [];
  private readonly endless = new Set<Node>();
  private readonly growth = new TypeGrowth();

  constructor(private readonly said: TsCompilerDiagnostic[]) {}

  refuses(
    { name, written, shown, local }: AskedCopy,
    handsFunctions: boolean,
    node: Node,
    sourceFile: SourceFile,
    diagnostics: TsCompilerDiagnostic[],
  ): boolean {
    if (this.endless.has(written)) return true;
    const within = this.open.filter((o) => o.name === name);
    if (within.length === 0) return false;
    if (handsFunctions) {
      const text = endlessCopySentence(shown);
      pushDiag(diagnostics, sourceFile, node, text, TS_CODES.RECURSION);
      return true;
    }
    const levels = within.map((o) => o.levels);
    const grows = this.growth.hasNoEnd(name, levels, node);
    if (local === true) {
      const copies = this.open.filter((o) => o.written === written).length;
      if (!grows && copies < MOST_COPIES_INSIDE_EACH_OTHER) return false;
      this.endless.add(written);
      const text = endlessSentence(shown, 'with a type');
      pushDiag(this.said, sourceFile, node, text, TS_CODES.RECURSION);
      return true;
    }
    if (holdsLiteralOfOwnCopy(sourceFile, typeArgumentsOf(written))) {
      const text = endlessLiteralSentence(shown);
      pushDiag(diagnostics, sourceFile, node, text, TS_CODES.RECURSION);
      return true;
    }
    if (!grows) return false;
    const text = growingTypeSentence(shown);
    const refusal = makeDiagnostic(sourceFile, node, text, TS_CODES.RECURSION);
    if (!diagnostics.some((d) => d.start === refusal.start && d.message === text))
      diagnostics.push(refusal);
    return true;
  }

  enter(copy: AskedCopy): void {
    this.open.push({ ...copy, levels: typeLevelsNow() });
  }

  leave(): void {
    this.open.pop();
  }

  during(copy: AskedCopy, run: () => void): void {
    this.enter(copy);
    try {
      run();
    } finally {
      this.leave();
    }
  }
}
