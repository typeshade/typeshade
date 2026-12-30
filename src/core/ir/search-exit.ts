import type { Stmt } from './nodes.js';

const SEARCH = Symbol('typeshade.searchExit');

type SearchExit = Stmt & { readonly [SEARCH]?: string };

export const searchExit = (method: string): Stmt => ({ s: 'break', [SEARCH]: method }) as Stmt;

export const searchLeftBy = (s: Stmt): string | undefined => (s as SearchExit)[SEARCH];
