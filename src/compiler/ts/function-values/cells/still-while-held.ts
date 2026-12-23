// Implements: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { classFunctionOf } from '../../lower/class-methods/model.js';
import { literalClassByName } from '../../object-classes/registry.js';
import { optionalInner } from '../../optional/registry.js';
import { isValueType } from '../captured.js';
import { isTaggedBase } from '../../tagged/state.js';
import { isFunctionValue } from '../registry.js';
import { isFresh, type Program } from './by-index.js';
import { SELF, isWritten, rootName, writtenObjects, type Structs } from './objects.js';
import { LITERAL_METHOD, type SharedCapture } from './requests.js';

function reachedFrom(name: string, funcs: ReadonlyMap<string, FuncDecl>): FuncDecl[] {
  const seen = new Set<string>();
  const waiting = [name];
  for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
    const f = funcs.get(at);
    if (f === undefined || seen.has(at)) continue;
    seen.add(at);
    const walk = (s: Stmt): void =>
      eachStmtExpr(
        s,
        (e) =>
          eachExpr(e, (x) => {
            if (x.op === 'call') waiting.push(x.fn);
          }),
        walk,
      );
    f.body.forEach(walk);
  }
  return [...seen].map((fn) => funcs.get(fn)!);
}

const carriesAnObject = (type: ShaderType): boolean =>
  !isValueType(type) || isFunctionValue(optionalInner(type) ?? type);

function mayHoldLiteral(
  type: ShaderType,
  structs: Structs,
  sourceFile: SourceFile,
  seen: Set<string> = new Set(),
): boolean {
  if (type.kind === 'array') return mayHoldLiteral(type.elem, structs, sourceFile, seen);
  if (type.kind !== 'struct') return false;
  const inner = optionalInner(type);
  if (inner !== undefined) return mayHoldLiteral(inner, structs, sourceFile, seen);
  if (seen.has(type.name)) return false;
  seen.add(type.name);
  const fields = structs.get(type.name)?.fields;
  return (
    fields === undefined ||
    isFunctionValue(type) ||
    isTaggedBase(sourceFile, type.name) ||
    literalClassByName(sourceFile, type.name) !== undefined ||
    fields.some((f) => mayHoldLiteral(f.type, structs, sourceFile, seen))
  );
}

function isOwnObject(program: Program, e: Expr): boolean {
  return isFresh(program, e) && (e.op !== 'call' || e.args.every((a) => !carriesAnObject(a.type)));
}

function ownObjects(program: Program, f: FuncDecl): ReadonlySet<string> {
  const own = new Set<string>();
  const shared = new Set<string>();
  const put = (name: string, value: Expr | undefined): void => {
    (value === undefined || isOwnObject(program, value) ? own : shared).add(name);
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'let') put(s.name, s.expr);
    if (s.s === 'var') put(s.name, s.init);
    if (s.s === 'assign' && s.target.op === 'varref') put(s.target.name, s.expr);
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  for (const name of [...shared, ...f.params.map((p) => p.name)]) own.delete(name);
  return own;
}

function storesOutside(
  f: FuncDecl,
  own: ReadonlySet<string>,
  holds: (type: ShaderType) => boolean,
): boolean {
  let out = false;
  const building = classFunctionOf(f)?.kind === 'ctor';
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' && holds(s.expr.type)) {
      const root = rootName(s.target) ?? '';
      if (!own.has(root) && !(building && root === SELF)) out = true;
    }
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  return out;
}

export function stillWhileHeld(
  capture: SharedCapture,
  program: Program,
  capturing: ReadonlySet<string>,
  sourceFile: SourceFile,
): boolean {
  const holds = (type: ShaderType): boolean => mayHoldLiteral(type, program.structs, sourceFile);
  const owner = program.funcs.get(capture.owner);
  if (capture.shown !== LITERAL_METHOD || owner === undefined) return false;
  if (holds(owner.ret)) return false;
  const running = reachedFrom(capture.owner, program.funcs);
  const own = new Map(running.map((f) => [f, ownObjects(program, f)]));
  if (running.some((f) => storesOutside(f, own.get(f)!, holds))) return false;
  const written = writtenObjects(running, capturing, (f) => own.get(f)!);
  return !isWritten(capture.type, written, program.structs);
}
