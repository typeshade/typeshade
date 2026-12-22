import type { RecursionRefusal } from '../../core/passes/recursion.js';
import type { WrittenFunction } from './written-functions.js';

export interface SaidRefusal {
  readonly fn: string;
  readonly sentence: string;
}

const PLACE = {
  around: ', a variable of a function around it',
  handed: ', a variable that a function handed to it uses',
  object: '',
  parameter: ', its parameter',
} as const;

const PLAIN = 'This is not supported yet (change 0163).';

export function recursionSentence(
  refusal: RecursionRefusal,
  written: ReadonlyMap<string, WrittenFunction>,
): SaidRefusal {
  const { gap } = refusal;
  const cycleOf = (fn: string): string => {
    const f = written.get(fn);
    const subject =
      f !== undefined && f.name === undefined ? 'The function written here' : `"${f?.name ?? fn}"`;
    return `${subject} is in a call cycle`;
  };
  if (gap.kind === 'entry')
    return { fn: refusal.fn, sentence: `${cycleOf(refusal.fn)}, and it is an entry. ${PLAIN}` };
  if (gap.kind === 'type') {
    return {
      fn: refusal.fn,
      sentence: `${cycleOf(refusal.fn)} that keeps a value of type ${gap.type} on the stack. ${PLAIN}`,
    };
  }
  if (gap.kind === 'raw') {
    return {
      fn: refusal.fn,
      sentence: `${cycleOf(refusal.fn)} with a statement that carries target text. ${PLAIN}`,
    };
  }
  const { fn, param } = gap.writes.find((w) => written.has(w.fn)) ?? gap.writes[0]!;
  const target = written.get(fn)?.params[param];
  if (target === undefined) return { fn, sentence: refusal.message };
  return {
    fn,
    sentence: `${cycleOf(fn)} that writes "${target.name}"${PLACE[target.from]}. ${PLAIN}`,
  };
}
