import type { CallExpression, Declaration, Node } from 'typescript/ast';
import type { Signature, Symbol, SymbolFlags } from 'typescript/sync';
import type { Meaning } from './meaning.js';

export interface DisplayLine {
  readonly text: string;
  readonly signature: Signature | undefined;
  readonly word: string;
}

export type CallText = (call: CallExpression, arrow: boolean) => string | undefined;

export interface Subject {
  readonly node: Node;
  readonly symbol: Symbol;
  readonly flags: SymbolFlags;
  readonly meaning: Meaning;
  readonly declaration: Declaration | undefined;
  readonly named: boolean;
  readonly aliasName: string | undefined;
  readonly callText: CallText | undefined;
}
