// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node } from 'typescript/ast';
import { isParameterDeclaration } from 'typescript/ast/is';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { classFunctionOf } from '../../lower/class-methods/model.js';
import { isValueType } from '../../object-type.js';
import { calledFunction } from './called.js';
import { captureCountOf, type SharedCapture } from './requests.js';
import { celledIn, noteCelled } from './registry.js';
import { escapes, isWritten, type Structs } from './objects.js';
import { SELF } from '../../receiver-name.js';

export interface Program {
  readonly funcs: ReadonlyMap<string, FuncDecl>;
  readonly structs: Structs;
  readonly written: ReadonlySet<string>;
  readonly held: ReadonlySet<string>;
  readonly exported: ReadonlySet<string>;
}

export type Indexed = Map<string, Map<number, Node>>;

function declarationIn(f: FuncDecl, name: string): Extract<Stmt, { s: 'let' | 'var' }> | undefined {
  let found: Extract<Stmt, { s: 'let' | 'var' }> | undefined;
  const walk = (s: Stmt): void => {
    if ((s.s === 'let' || s.s === 'var') && s.name === name) found ??= s;
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  return found;
}

function assignsWhole(f: FuncDecl, name: string): boolean {
  let out = false;
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' && (s.target.op === 'varref' || s.target.op === 'param'))
      out ||= s.target.name === name;
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  return out;
}

function declaredByFor(f: FuncDecl, name: string): boolean {
  let out = false;
  const walk = (s: Stmt): void => {
    if (s.s === 'for' && (s.init.s === 'var' || s.init.s === 'let')) out ||= s.init.name === name;
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  return out;
}

function reassigns(f: FuncDecl, type: ShaderType): boolean {
  let out = false;
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' && (s.target.op === 'varref' || s.target.op === 'param'))
      out ||= typeKey(s.target.type) === typeKey(type);
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  return out;
}

export function isFresh(program: Program, e: Expr): boolean {
  if (e.op === 'construct')
    return e.args.every((a) => a.op === 'lit' || isValueType(a.type) || isFresh(program, a));
  const callee = program.funcs.get(calledFunction(e) ?? '');
  return callee !== undefined && classFunctionOf(callee)?.kind === 'ctor';
}

export const writtenName = (name: string): string => (name === SELF ? 'this' : name);

export const sharedElsewhere = (name: string): string =>
  `the object of "${writtenName(name)}" is also stored, returned or given a second name`;

export function indexer(program: Program, indexed: Indexed, capture: SharedCapture) {
  const { site } = capture;
  const authored = (name: string): string =>
    name === capture.irName ? capture.name : writtenName(name);
  const done = new Set<string>();

  const celled = (fn: string, name: string, type: ShaderType, existing: boolean): void => {
    if (!celledIn(fn).has(name)) noteCelled(fn, { irName: name, type, site, existing });
  };

  const local = (fn: string, name: string, given: boolean): string | undefined => {
    const f = program.funcs.get(fn)!;
    const declared = declarationIn(f, name);
    if (declared === undefined) return `"${authored(name)}" is not a variable of "${fn}"`;
    if (declaredByFor(f, name)) return `"${authored(name)}" is a loop counter, new on each trip`;
    const init = declared.s === 'var' ? declared.init : declared.expr;
    const type = declared.s === 'var' ? declared.type : declared.expr.type;
    const isOwner = fn === capture.owner && name === capture.irName;
    if (isOwner && init?.op !== 'member' && isParameterDeclaration(site))
      return `"${fn}" assigns "${authored(name)}" as a whole`;
    if (!isValueType(type)) {
      if (given && [...program.funcs.values()].some((g) => reassigns(g, type)))
        return `an object of the type of "${authored(name)}" is assigned as a whole somewhere`;
      if (init !== undefined && !isFresh(program, init))
        return `"${authored(name)}" may name an object that already has a name`;
      if (isWritten(type, program.written, program.structs) && escapes(program.funcs, fn, name))
        return sharedElsewhere(name);
    }
    celled(fn, name, type, false);
    return undefined;
  };

  const parameter = (fn: string, name: string, given = false): string | undefined => {
    if (done.has(`${fn}:${name}`)) return undefined;
    done.add(`${fn}:${name}`);
    const f = program.funcs.get(fn);
    if (f === undefined) return `"${fn}" is not a function of this file`;
    const at = f.params.findIndex((p) => p.name === name);
    if (at < 0) return local(fn, name, given);
    const { type } = f.params[at]!;
    if (f.stage !== undefined || f.kernel === true)
      return `"${fn}" is an entry point or a kernel function, which the host calls`;
    if (program.exported.has(fn))
      return `"${fn}" is exported, so a host passes it the object itself`;
    if (program.held.has(fn)) return `"${fn}", which takes it, is held as a function value too`;
    if (!isValueType(type)) {
      if (at >= captureCountOf(fn) && assignsWhole(f, name))
        return `"${fn}" assigns "${authored(name)}" as a whole`;
      if (isWritten(type, program.written, program.structs) && escapes(program.funcs, fn, name))
        return sharedElsewhere(name);
    }
    const mine = indexed.get(fn) ?? new Map<number, Node>();
    indexed.set(fn, mine.set(at, site));
    celled(fn, name, type, true);
    return arguments_(fn, at, given || at >= captureCountOf(fn));
  };

  const argument = (from: string, a: Expr, given: boolean): string | undefined => {
    if (a.op === 'varref' || a.op === 'param') {
      const g = program.funcs.get(from)!;
      const at = g.params.findIndex((p) => p.name === a.name);
      if (at < 0) return local(from, a.name, given);
      if (!isValueType(a.type) || at < captureCountOf(from)) return parameter(from, a.name, given);
      celled(from, a.name, g.params[at]!.type, false);
      return undefined;
    }
    return isFresh(program, a)
      ? undefined
      : 'a call passes it something that is no variable of its own, such as a field or an element';
  };

  const arguments_ = (fn: string, at: number, given: boolean): string | undefined => {
    for (const g of program.funcs.values()) {
      const passed: Expr[] = [];
      const walk = (s: Stmt): void =>
        eachStmtExpr(
          s,
          (e) =>
            eachExpr(e, (x) => {
              if (x.op === 'call' && calledFunction(x) === fn && x.args[at] !== undefined)
                passed.push(x.args[at]!);
            }),
          walk,
        );
      g.body.forEach(walk);
      for (const a of passed) {
        const why = argument(g.name, a, given);
        if (why !== undefined) return why;
      }
    }
    return undefined;
  };

  return parameter;
}
