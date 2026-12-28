import { equal, joinAll, type State, type Target } from './state.js';

export interface JumpTargets {
  readonly find: (label: string | undefined, isContinue: boolean) => Target | undefined;
  readonly within: (label: string | undefined, walk: () => State) => State;
  readonly loop: (
    label: string | undefined,
    entry: State,
    run: (head: State, t: Target) => { back: State; exit: State },
  ) => State;
}

const target = (label: string | undefined, loop: boolean): Target => ({
  label,
  loop,
  breaks: [],
  continues: [],
});

export function jumpTargets(): JumpTargets {
  const targets: Target[] = [];
  return {
    find: (label, isContinue) => {
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i]!;
        if (label !== undefined ? t.label === label : isContinue ? t.loop : true) {
          if (isContinue && !t.loop) continue;
          return t;
        }
      }
      return undefined;
    },
    within: (label, walk) => {
      const t = target(label, false);
      targets.push(t);
      const after = walk();
      targets.pop();
      return joinAll([after, ...t.breaks]);
    },
    loop: (label, entry, run) => {
      let head: State = entry;
      let exit: State = null;
      for (let round = 0; round < 3; round++) {
        const t = target(label, true);
        targets.push(t);
        const r = run(head, t);
        targets.pop();
        exit = joinAll([r.exit, ...t.breaks]);
        const next = joinAll([entry, r.back, ...t.continues]);
        if (equal(next, head)) break;
        head = next;
      }
      return exit;
    },
  };
}
