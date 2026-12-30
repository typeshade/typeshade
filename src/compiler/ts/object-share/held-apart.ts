import type { VariableDeclaration } from 'typescript/ast';
import { nodeRunTable } from '../source-file/run-state.js';

const APART = nodeRunTable<VariableDeclaration, true>();

export const holdApart = (decl: VariableDeclaration): void => void APART.set(decl, true);

export const isHeldApart = (decl: VariableDeclaration): boolean => APART.get(decl) === true;

const COPIED = nodeRunTable<VariableDeclaration, boolean>();

export const noteCopied = (decl: VariableDeclaration, isCopied: boolean): void =>
  void COPIED.set(decl, isCopied);

export const holdsItsOwnCopy = (decl: VariableDeclaration): boolean =>
  isHeldApart(decl) || COPIED.get(decl) === true;
