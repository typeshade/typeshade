import type { Expr, FuncDecl, StructDecl, Stmt } from '../../ir/index.js';
import { boolT, u32T, voidT, type ShaderType } from '../../ir/types.js';
import { CHECK_FN, checkFacts, isCheckCall } from '../../check-message.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { ERROR_CODE_SHIFT, ERROR_NAMES } from './names.js';
import { zeroValue } from '../zero-value.js';

type Call = Extract<Expr, { op: 'call' }>;

const atomicWordT: ShaderType = { kind: 'atomic', elem: 'u32' };
const stop: Expr = { op: 'varref', type: boolT, name: ERROR_NAMES.stop };
const word: Expr = {
  op: 'member',
  type: atomicWordT,
  field: 'word',
  base: {
    op: 'varref',
    type: { kind: 'struct', name: ERROR_NAMES.struct },
    name: ERROR_NAMES.binding,
  },
};

export type Raise = (packed: Expr) => Stmt;

export const raiseAtomic: Raise = (packed) => ({
  s: 'call',
  expr: { op: 'call', type: voidT, fn: 'atomicMax', args: [word, packed] },
});

export function recordStatement(call: Call, raise: Raise = raiseAtomic): Stmt {
  const facts = checkFacts(call);
  const packed: Expr = { op: 'lit', type: u32T, value: facts.code * ERROR_CODE_SHIFT + facts.site };
  return {
    s: 'if',
    arms: [
      {
        cond: call.args[0]!,
        body: [
          raise(packed),
          { s: 'assign', target: stop, expr: { op: 'lit', type: boolT, value: true } },
        ],
      },
    ],
  };
}

export const hasCheck = (body: readonly Stmt[]): boolean => {
  let found = false;
  const scan = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= isCheckCall(x);
        }),
      scan,
    );
  body.forEach(scan);
  return found;
};

export function failingFunctions(funcs: readonly FuncDecl[]): ReadonlySet<string> {
  const failing = new Set(funcs.filter((f) => hasCheck(f.body)).map((f) => f.name));
  const names = new Set(funcs.map((f) => f.name));
  for (let grew = true; grew;) {
    grew = false;
    for (const f of funcs) {
      if (failing.has(f.name) || !callsAny(f.body, failing, names)) continue;
      failing.add(f.name);
      grew = true;
    }
  }
  return failing;
}

function callsAny(
  body: readonly Stmt[],
  targets: ReadonlySet<string>,
  names: ReadonlySet<string>,
): boolean {
  let found = false;
  const scan = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && names.has(x.fn) && targets.has(x.fn)) found = true;
        }),
      scan,
    );
  body.forEach(scan);
  return found;
}

export function rewriteChecks(body: readonly Stmt[], raise: Raise = raiseAtomic): Stmt[] {
  const each = (b: readonly Stmt[]): Stmt[] => b.flatMap(one);
  const one = (s: Stmt): Stmt[] => {
    switch (s.s) {
      case 'call':
        return isCheckCall(s.expr) ? [recordStatement(s.expr as Call, raise)] : [s];
      case 'if':
        return [
          {
            ...s,
            arms: s.arms.map((a) => ({ cond: a.cond, body: each(a.body) })),
            ...(s.elseBody ? { elseBody: each(s.elseBody) } : {}),
          },
        ];
      case 'for':
        return [{ ...s, body: each(s.body) }];
      case 'switch':
        return [
          {
            ...s,
            cases: s.cases.map((c) => ({ values: c.values, body: each(c.body) })),
            ...(s.defaultBody ? { defaultBody: each(s.defaultBody) } : {}),
          },
        ];
      default:
        return [s];
    }
  };
  return each(body);
}

const isJump = (s: Stmt): boolean =>
  s.s === 'return' || s.s === 'break' || s.s === 'continue' || s.s === 'discard';

function readsAny(s: Stmt, names: ReadonlySet<string>): boolean {
  let found = false;
  const visit = (b: Stmt): void =>
    eachStmtExpr(
      b,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'varref' && names.has(x.name)) found = true;
        }),
      visit,
    );
  if (names.size > 0) visit(s);
  return found;
}

const TEMP = '_';

function isQuietDeclaration(s: Stmt): boolean {
  if (s.s !== 'let' && s.s !== 'var') return false;
  if (s.name.startsWith(TEMP)) return true;
  let calls = false;
  eachStmtExpr(
    s,
    (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'call' && x.declRef !== undefined) calls = true;
      }),
    () => {},
  );
  return !calls;
}

// Why: Tint refuses a derivative after `if (_err_stop) { return …; }`, and the function that takes the
// argument can hold one, so the stop follows the statement that reads the argument.
const ARGUMENT_TEMP = `${TEMP}arg`;

export function stopAfterFailures(
  f: FuncDecl,
  failing: ReadonlySet<string>,
  structs: ReadonlyMap<string, StructDecl>,
): Stmt[] {
  const names = new Set([...failing, CHECK_FN]);
  const leave: Stmt = {
    s: 'if',
    arms: [
      {
        cond: stop,
        body: [
          f.ret.kind === 'void'
            ? { s: 'return' }
            : { s: 'return', expr: zeroValue(f.ret, structs) },
        ],
      },
    ],
  };
  const canFail = (s: Stmt): boolean => {
    let found = false;
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && names.has(x.fn)) found = true;
        }),
      () => {},
    );
    return found;
  };
  const each = (b: readonly Stmt[]): Stmt[] => {
    const waiting = new Set<string>();
    return b.flatMap((s): Stmt[] => {
      const reads = readsAny(s, waiting);
      const isArgument = s.s === 'let' && s.name.startsWith(ARGUMENT_TEMP);
      if (s.s === 'let' && (reads || (isArgument && canFail(s)))) {
        waiting.add(s.name);
        return [s];
      }
      const done = one(s);
      if (waiting.size === 0 || (!reads && isQuietDeclaration(s))) return done;
      waiting.clear();
      if (!reads) return [leave, ...done];
      return done.at(-1) === leave || isJump(s) ? done : [...done, leave];
    });
  };
  const tail = (s: Stmt, out: Stmt): Stmt[] => (isJump(s) || !canFail(s) ? [out] : [out, leave]);
  const one = (s: Stmt): Stmt[] => {
    switch (s.s) {
      case 'if':
        return tail(s, {
          ...s,
          arms: s.arms.map((a) => ({ cond: a.cond, body: each(a.body) })),
          ...(s.elseBody ? { elseBody: each(s.elseBody) } : {}),
        });
      case 'for':
        return tail(s, { ...s, body: each(s.body) });
      case 'switch':
        return tail(s, {
          ...s,
          cases: s.cases.map((c) => ({ values: c.values, body: each(c.body) })),
          ...(s.defaultBody ? { defaultBody: each(s.defaultBody) } : {}),
        });
      default:
        return tail(s, s);
    }
  };
  return each(f.body);
}
