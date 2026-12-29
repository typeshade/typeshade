import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { kernelGuard } from '../../../core/passes/kernel-stores.js';
import { inTheUnitNamed, unitOf } from '../sequence/moved.js';

const AWAITS = '__awaitsItsGuard';

interface Awaiting {
  [AWAITS]?: true;
}

type Bodies = (body: readonly Stmt[]) => readonly Stmt[];

function guardedOf(s: Stmt): Stmt | undefined {
  if (s.s !== 'if' || unitOf(s) !== undefined || s.elseBody !== undefined) return undefined;
  const [arm, ...others] = s.arms;
  return others.length === 0 && arm!.body.length === 1 ? arm!.body[0] : undefined;
}

const isReadAhead = (s: Stmt): boolean => s.s === 'let' && unitOf(s) === undefined;

function startOfUnit(out: readonly Stmt[], unit: string): number {
  let start = out.length;
  while (start > 1 && isReadAhead(out[start - 1]!)) start--;
  if (start === 0 || unitOf(out[start - 1]!) !== unit) return out.length;
  while (start > 0 && unitOf(out[start - 1]!) === unit) start--;
  return start;
}

function withBodies(s: Stmt, to: Bodies): Stmt {
  if (s.s === 'for') {
    const body = to(s.body);
    return body === s.body ? s : { ...s, body };
  }
  if (s.s === 'if') {
    const arms = s.arms.map((a) => ({ ...a, body: to(a.body) }));
    const elseBody = s.elseBody && to(s.elseBody);
    if (elseBody === s.elseBody && arms.every((a, i) => a.body === s.arms[i]!.body)) return s;
    return elseBody === undefined ? { ...s, arms } : { ...s, arms, elseBody };
  }
  if (s.s !== 'switch') return s;
  const cases = s.cases.map((c) => ({ ...c, body: to(c.body) }));
  const defaultBody = s.defaultBody && to(s.defaultBody);
  if (defaultBody === s.defaultBody && cases.every((c, i) => c.body === s.cases[i]!.body)) return s;
  return defaultBody === undefined ? { ...s, cases } : { ...s, cases, defaultBody };
}

export function guardUnitsLater(body: readonly Stmt[]): readonly Stmt[] {
  const out: Stmt[] = [];
  let changed = false;
  for (const written of body) {
    const s = withBodies(written, guardUnitsLater);
    changed ||= s !== written;
    const guarded = guardedOf(s);
    const unit = guarded === undefined ? undefined : unitOf(guarded);
    const start = unit === undefined ? out.length : startOfUnit(out, unit);
    if (guarded === undefined || unit === undefined || start === out.length) {
      out.push(s);
      continue;
    }
    const later: Stmt & Awaiting = { ...guarded, [AWAITS]: true };
    out.push(...inTheUnitNamed(unit, [...out.splice(start), later]));
    changed = true;
  }
  return changed ? out : body;
}

export function guardWaitingUnits(funcs: readonly FuncDecl[]): void {
  for (const f of funcs) {
    if (f.kernel !== true) continue;
    const guard = kernelGuard(f, funcs);
    const guarded: Bodies = (body) => {
      const out = body.flatMap((s): Stmt[] => {
        if ((s as Awaiting)[AWAITS] !== true) return [withBodies(s, guarded)];
        const { [AWAITS]: _, ...plain } = s as Stmt & Awaiting;
        return guard(plain as Stmt);
      });
      return out.length === body.length && out.every((s, i) => s === body[i]) ? body : out;
    };
    (f as { body: readonly Stmt[] }).body = guarded(f.body);
  }
}
