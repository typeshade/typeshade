import type { Expr } from '../../../../core/ir/nodes.js';

const CHOSEN = Symbol('typeshade.chosenHandle');

type Chosen = Expr & { readonly [CHOSEN]?: true };

export const chosenHandle = <E extends Expr>(e: E): E => ({ ...e, [CHOSEN]: true });

export const isChosenHandle = (e: Expr): boolean => (e as Chosen)[CHOSEN] === true;
