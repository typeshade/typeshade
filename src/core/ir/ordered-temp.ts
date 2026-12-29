import type { Stmt } from './nodes.js';

type OrderedTemp = Stmt & { readonly orderedTemp: true };

export const orderedTemp = (s: Stmt): OrderedTemp => ({ ...s, orderedTemp: true });

export const isOrderedTemp = (s: Stmt): boolean => 'orderedTemp' in s;
