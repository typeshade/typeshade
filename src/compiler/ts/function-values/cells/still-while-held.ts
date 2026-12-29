// Implements: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { classFunctionOf } from '../../lower/class-methods/model.js';
import { literalClassByName } from '../../object-classes/registry.js';
import { optionalInner } from '../../optional/registry.js';
import { isTaggedBase } from '../../tagged/state.js';
import { isFunctionValue } from '../registry.js';
import { calledFunction } from './called.js';
import type { Program } from './by-index.js';
import { ownObjects, type OwnObjects } from './own-objects.js';
import { isWritten, rootName, writtenObjects, type Structs } from './objects.js';
import { LITERAL_METHOD, type SharedCapture } from './requests.js';
import { SELF } from '../../receiver-name.js';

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
            const fn = calledFunction(x);
            if (fn !== undefined) waiting.push(fn);
          }),
        walk,
      );
    f.body.forEach(walk);
  }
  return [...seen].map((fn) => funcs.get(fn)!);
}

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

interface Running {
  readonly funcs: readonly FuncDecl[];
  readonly own: OwnObjects;
}

function runningIn(owner: FuncDecl, program: Program): Running {
  const funcs = reachedFrom(owner.name, program.funcs);
  return { funcs, own: ownObjects(program, owner, funcs) };
}

function writes(
  type: ShaderType,
  { funcs, own }: Running,
  program: Program,
  capturing: ReadonlySet<string>,
): boolean {
  const written = writtenObjects(funcs, capturing, (f) => own.get(f)!);
  return isWritten(type, written, program.structs);
}

export function isWrittenWhileRuns(
  name: string,
  type: ShaderType,
  program: Program,
  capturing: ReadonlySet<string>,
): boolean {
  const owner = program.funcs.get(name);
  return owner === undefined || writes(type, runningIn(owner, program), program, capturing);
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
  const running = runningIn(owner, program);
  if (running.funcs.some((f) => storesOutside(f, running.own.get(f)!, holds))) return false;
  return !writes(capture.type, running, program, capturing);
}
