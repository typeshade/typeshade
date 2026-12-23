import type { CallExpression, Declaration, Node } from 'typescript/ast';
import type { Signature, Symbol, SymbolFlags } from 'typescript/sync';
import type { Meaning } from './meaning.js';

export interface DisplayLine {
  readonly valueName?: string | undefined;
  readonly text: string;
  readonly signature: Signature | undefined;
  readonly word: string;
}

export interface CalledLine {
  readonly name: string | undefined;
  text(call: CallExpression, arrow: boolean): string;
}

export interface Subject {
  readonly node: Node;
  readonly symbol: Symbol;
  readonly flags: SymbolFlags;
  readonly meaning: Meaning;
  readonly declaration: Declaration | undefined;
  readonly named: boolean;
  readonly aliasName: string | undefined;
  readonly called: CalledLine | undefined;
}
