import type { FuncDecl, ModuleDecl } from '../../ir/index.js';
import { boolT, u32T } from '../../ir/types.js';
import { stageOf } from '../../ir/index.js';
import { checkUnsupported } from '../../check-message.js';
import { reachFrom } from '../stage-bindings.js';
import { ERROR_NAMES } from './names.js';
import { fragmentOutput } from './fragment-output.js';
import { holdsCollective } from './collective.js';
import {
  failingFunctions,
  hasCheck,
  rewriteChecks,
  stopAfterFailures,
  type Raise,
} from './rewrite.js';

const wordRef = { op: 'varref', type: u32T, name: ERROR_NAMES.word } as const;

const raiseWord: Raise = (packed) => ({
  s: 'assign',
  target: wordRef,
  expr: { op: 'call', type: u32T, fn: 'max', args: [wordRef, packed] },
});

export function errorRecordGlsl(m: ModuleDecl, target: string): ModuleDecl {
  if (!m.funcs.some((f) => hasCheck(f.body))) return m;
  const failing = failingFunctions(m.funcs);
  const reaching = m.funcs.filter(
    (f) => stageOf(f) !== undefined && [...reachFrom(m, [f]).fns].some((g) => failing.has(g)),
  );
  if (reaching.length === 0) return m;
  if (reaching.some((f) => stageOf(f) !== 'fragment')) throw checkUnsupported(target);
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const taken = new Set(m.funcs.map((f) => f.name));
  const wrapped = reaching.map((f) =>
    fragmentOutput(
      f,
      rewriteChecks(stopAfterFailures(f, failing, structs, holdsCollective(m, f)), raiseWord),
      structs,
      taken,
    ),
  );
  const byName = new Map(reaching.map((f, i) => [f.name, wrapped[i]!]));
  const funcs = m.funcs.flatMap((f): FuncDecl[] => {
    const w = byName.get(f.name);
    return w !== undefined
      ? [w.helper, w.entry]
      : [{ ...f, body: rewriteChecks(f.body, raiseWord) }];
  });
  return {
    ...m,
    structs: [...m.structs, ...wrapped.map((w) => w.struct)],
    vars: [
      ...(m.vars ?? []),
      { name: ERROR_NAMES.stop, space: 'private', type: boolT },
      { name: ERROR_NAMES.word, space: 'private', type: u32T },
    ],
    funcs,
  };
}
