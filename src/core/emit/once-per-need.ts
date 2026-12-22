import type { Expr } from '../ir/index.js';

type Spell = (x: Expr, need: number) => string;

export function oncePerNeed(spell: Spell): Spell {
  const spelled = new Map<Expr, string[]>();
  return (x, need) => {
    if (x.op !== 'binop') return spell(x, need);
    let texts = spelled.get(x);
    if (texts === undefined) spelled.set(x, (texts = []));
    return (texts[need] ??= spell(x, need));
  };
}
