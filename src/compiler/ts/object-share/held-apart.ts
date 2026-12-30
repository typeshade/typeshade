import type { VariableDeclaration } from 'typescript/ast';
import { nodeRunTable } from '../source-file/run-state.js';

const APART = nodeRunTable<VariableDeclaration, true>();

export const holdApart = (decl: VariableDeclaration): void => void APART.set(decl, true);

export const isHeldApart = (decl: VariableDeclaration): boolean => APART.get(decl) === true;

const COPIED = nodeRunTable<VariableDeclaration, boolean>();

export const noteCopied = (decl: VariableDeclaration, copied: boolean): void =>
  void COPIED.set(decl, copied);

export const isCopied = (decl: VariableDeclaration): boolean => COPIED.get(decl) === true;
