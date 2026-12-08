import type { StructDecl, FuncDecl, Expr, Stmt } from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { ioAttrOf, retIoAttrOf } from '../../ir/entry-io.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { collectLocals, collectMutatedRoots } from '../../passes/opt/expr-utils.js';
import { singleExitBody } from '../../passes/single-exit.js';
import { mapExpr, mapStmt } from '../../passes/opt/ir-transform.js';
import { emitBody, emitExpr as emitExprNeutral, type ParenMode } from '../../emit.js';
import { glslType, isIntType } from './spelling.js';
import { builtinOut, builtinInRead, structByName, glslInterpolation } from './entry-builtins.js';
import { glslEs300Backend } from './backend.js';
import { GLSL_FRAGMENT_OUTPUT } from '../../spelling-entry-io.js';
import { freshLocal } from './fresh-local.js';
import { allocateInputNames, inputSlotKey } from './entry-input-names.js';

function scatterTargets(
  f: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
  outName: (n: string) => string,
  retName: string,
): Set<string> {
  const out = new Set<string>();
  if (f.ret.kind === 'struct') {
    for (const sf of structByName(structs, f.ret.name).fields) {
      const { builtin, location } = ioAttrOf(sf);
      if (builtin) out.add(builtinOut(builtin));
      else if (location !== undefined) out.add(outName(sf.name));
    }
  } else if (f.ret.kind !== 'void') {
    const { builtin } = retIoAttrOf(f);
    out.add(builtin ? builtinOut(builtin) : retName);
  }
  return out;
}

function bareParamSource(
  p: FuncDecl['params'][number],
  inputs: ReadonlyMap<string, string>,
): string {
  const bi = ioAttrOf(p).builtin;
  return bi ? builtinInRead(bi, p.type) : inputs.get(inputSlotKey({ param: p.name }))!;
}

function structFieldSources(
  p: FuncDecl['params'][number],
  structs: ReadonlyMap<string, StructDecl>,
  inputs: ReadonlyMap<string, string>,
): Map<string, string> {
  const out = new Map<string, string>();
  if (p.type.kind !== 'struct') return out;
  for (const sf of structByName(structs, p.type.name).fields) {
    const { builtin } = ioAttrOf(sf);
    out.set(
      sf.name,
      builtin
        ? builtinInRead(builtin, sf.type)
        : inputs.get(inputSlotKey({ param: p.name, field: sf.name }))!,
    );
  }
  return out;
}

function onlyFieldReads(shape: { prelude: readonly Stmt[]; ret?: Expr }, name: string): boolean {
  const mutated = new Set<string>();
  collectMutatedRoots(shape.prelude, mutated);
  if (mutated.has(name)) return false;
  let refs = 0;
  let asBase = 0;
  const count = (e: Expr): Expr => {
    if ((e.op === 'param' || e.op === 'varref') && e.name === name) refs++;
    if (
      e.op === 'member' &&
      (e.base.op === 'param' || e.base.op === 'varref') &&
      e.base.name === name
    )
      asBase++;
    return e;
  };
  for (const st of shape.prelude) mapStmt(st, count);
  if (shape.ret !== undefined) mapExpr(shape.ret, count);
  return refs > 0 && refs === asBase;
}

function substituteFields(
  shape: { prelude: readonly Stmt[]; ret?: Expr },
  inlined: ReadonlyMap<string, ReadonlyMap<string, string>>,
): { prelude: readonly Stmt[]; ret?: Expr } {
  if (inlined.size === 0) return shape;
  const rx = (e: Expr): Expr => {
    if (e.op !== 'member') return e;
    const base = e.base;
    if (base.op !== 'param' && base.op !== 'varref') return e;
    const src = inlined.get(base.name)?.get(e.field);
    return src === undefined ? e : { op: 'varref', name: src, type: e.type };
  };
  return {
    prelude: shape.prelude.map((st) => mapStmt(st, rx)),
    ...(shape.ret !== undefined ? { ret: mapExpr(shape.ret, rx) } : {}),
  };
}

function directCtorArgs(
  ret: Expr | undefined,
  retName: string,
  fields: readonly StructDecl['fields'][number][],
  outNames: ReadonlySet<string>,
): readonly Expr[] | undefined {
  if (ret?.op !== 'construct') return undefined;
  if (ret.type.kind !== 'struct' || ret.type.name !== retName) return undefined;
  if (ret.args.length !== fields.length) return undefined;
  let touchesTarget = false;
  for (const a of ret.args)
    mapExpr(a, (e) => {
      if ((e.op === 'param' || e.op === 'varref') && outNames.has(e.name)) touchesTarget = true;
      return e;
    });
  return touchesTarget ? undefined : ret.args;
}

function renameParams(
  shape: { prelude: readonly Stmt[]; ret?: Expr },
  renames: ReadonlyMap<string, string>,
): { prelude: readonly Stmt[]; ret?: Expr } {
  const active = [...renames].filter(([from, to]) => from !== to);
  if (active.length === 0) return shape;
  const map = new Map(active);
  const rx = (e: Expr): Expr =>
    (e.op === 'param' || e.op === 'varref') && map.has(e.name)
      ? { ...e, name: map.get(e.name)! }
      : e;
  return {
    prelude: shape.prelude.map((st) => mapStmt(st, rx)),
    ...(shape.ret !== undefined ? { ret: mapExpr(shape.ret, rx) } : {}),
  };
}

function topLevelLocals(body: readonly Stmt[]): string[] {
  const out: string[] = [];
  for (const s of body) if (s.s === 'let' || s.s === 'var') out.push(s.name);
  return out;
}

export function emitGlslEntry(
  f: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
  parens?: ParenMode,
  globals: ReadonlySet<string> = new Set(),
): string {
  const stage: 'vertex' | 'fragment' = stageOf(f) === 'fragment' ? 'fragment' : 'vertex';
  const lines: string[] = [];

  const vertexOutputs =
    stage === 'vertex' && f.ret.kind === 'struct'
      ? structByName(structs, f.ret.name)
          .fields.filter((sf) => !ioAttrOf(sf).builtin && ioAttrOf(sf).location !== undefined)
          .map((sf) => sf.name)
      : [];
  const inputs = allocateInputNames(
    f,
    structs,
    stage === 'vertex',
    stage === 'vertex' ? [...globals, ...vertexOutputs] : [],
  );
  const inNames = new Set<string>();
  const retName = freshLocal(GLSL_FRAGMENT_OUTPUT, [...globals, ...inputs.values()]);
  for (const p of f.params) {
    const fields =
      p.type.kind === 'struct'
        ? structByName(structs, p.type.name).fields.map((sf) => ({
            name: sf.name,
            type: sf.type,
            ...ioAttrOf(sf),
          }))
        : [{ name: p.name, type: p.type, ...ioAttrOf(p) }];
    for (const s of fields) {
      if (s.builtin) continue;
      if (s.location === undefined)
        throw new UnsupportedFeatureError(
          `glsl-es300: entry '${f.name}' input '${s.name}' has neither @location nor @builtin`,
        );
      const qual = stage === 'vertex' ? `layout(location = ${s.location}) ` : '';
      const flat = stage === 'fragment' ? glslInterpolation(s.interpolate, isIntType(s.type)) : '';
      const spelled = inputs.get(
        inputSlotKey(
          p.type.kind === 'struct' ? { param: p.name, field: s.name } : { param: p.name },
        ),
      )!;
      lines.push(`${qual}${flat}in ${glslType(s.type)} ${spelled};`);
      inNames.add(spelled);
    }
  }
  if (stage === 'vertex') {
    const io = f.ret.kind === 'struct' ? structs.get(f.ret.name)?.fields : undefined;
    const steady =
      io?.some((x) => x.builtin === 'position' && /@invariant\b/.test(x.attr ?? '')) ??
      /@invariant\b/.test(f.retAttr ?? '');
    if (steady) lines.push('invariant gl_Position;');
  }
  if (
    f.ret.kind !== 'struct' &&
    f.ret.kind !== 'void' &&
    stage === 'vertex' &&
    retIoAttrOf(f).builtin === undefined
  ) {
    throw new UnsupportedFeatureError(
      `glsl-es300: entry '${f.name}' returns a bare non-struct vertex output — GLSL links varyings by NAME; use an ioStruct so both stages share the field name`,
    );
  }
  const outSpelling = new Map<string, string>();
  if (stage === 'fragment' && f.ret.kind === 'struct') {
    const fields = structByName(structs, f.ret.name).fields.filter(
      (sf) => !ioAttrOf(sf).builtin && ioAttrOf(sf).location !== undefined,
    );
    const unavailableOut = [
      ...inNames,
      ...globals,
      GLSL_FRAGMENT_OUTPUT,
      ...fields.map((x) => x.name),
    ];
    for (const sf of fields) {
      if (!inNames.has(sf.name) && !globals.has(sf.name)) continue;
      const fresh = freshLocal(`${sf.name.replace(/_+$/u, '')}_out`, unavailableOut);
      unavailableOut.push(fresh);
      outSpelling.set(sf.name, fresh);
    }
  }
  const outName = (n: string): string => outSpelling.get(n) ?? n;
  const retFields =
    f.ret.kind === 'struct'
      ? structByName(structs, f.ret.name).fields.map((sf) => ({
          name: sf.name,
          type: sf.type,
          ...ioAttrOf(sf),
        }))
      : f.ret.kind === 'void'
        ? []
        : [{ name: retName, type: f.ret, ...retIoAttrOf(f) }];
  for (const s of retFields) {
    if (s.builtin) continue;
    if (s.location === undefined)
      throw new UnsupportedFeatureError(
        `glsl-es300: entry '${f.name}' output '${s.name}' has neither @location nor @builtin`,
      );
    const qual = stage === 'fragment' ? `layout(location = ${s.location}) ` : '';
    const flat = stage === 'vertex' ? glslInterpolation(s.interpolate, isIntType(s.type)) : '';
    lines.push(`${qual}${flat}out ${glslType(s.type)} ${outName(s.name)};`);
  }

  const outNames = scatterTargets(f, structs, outName, retName);
  const shape = singleExitBody(f.body);
  const usable =
    shape !== undefined &&
    (shape.ret !== undefined) === (f.ret.kind !== 'void') &&
    !topLevelLocals(f.body).some((n) => outNames.has(n));
  const taken = new Set([...outNames, ...inNames, ...topLevelLocals(f.body)]);
  const unavailable = [...taken, ...globals];

  const bodyLocals = new Set<string>();
  collectLocals(f.body, bodyLocals);
  const inlinedFields = new Map<string, ReadonlyMap<string, string>>();
  if (usable && shape !== undefined)
    for (const prm of f.params) {
      if (prm.type.kind !== 'struct') continue;
      const src = structFieldSources(prm, structs, inputs);
      if ([...src.values()].some((t) => bodyLocals.has(t))) continue;
      if (!onlyFieldReads(shape, prm.name)) continue;
      inlinedFields.set(prm.name, src);
    }

  const gatherLocal = new Map<string, string>();
  if (usable)
    for (const prm of f.params) {
      if (inlinedFields.has(prm.name)) continue;
      if (prm.type.kind !== 'struct' && bareParamSource(prm, inputs) === prm.name) continue;
      const local = taken.has(prm.name) ? freshLocal(`${prm.name}_in`, unavailable) : prm.name;
      taken.add(local);
      unavailable.push(local);
      gatherLocal.set(prm.name, local);
    }
  const direct = usable
    ? substituteFields(renameParams(shape, gatherLocal), inlinedFields)
    : undefined;

  const impl = freshLocal(`${f.name.replace(/_+$/u, '')}_impl`, [
    ...unavailable,
    ...f.params.map((p) => p.name),
    ...bodyLocals,
  ]);
  if (direct === undefined) {
    const params = f.params.map((p) => `${glslType(p.type)} ${p.name}`).join(', ');
    const retTy = f.ret.kind === 'void' ? 'void' : glslType(f.ret);
    lines.push('');
    lines.push(
      `${retTy} ${impl}(${params}) {\n${emitBody(f.body, 1, glslEs300Backend, parens)}\n}`,
    );
  }

  const body: string[] = [];
  const args: string[] = [];
  for (const p of f.params) {
    const local = gatherLocal.get(p.name) ?? p.name;
    if (inlinedFields.has(p.name)) continue;
    if (p.type.kind === 'struct') {
      const s = structByName(structs, p.type.name);
      body.push(`  ${glslType(p.type)} ${local};`);
      for (const sf of s.fields) {
        const { builtin } = ioAttrOf(sf);
        body.push(
          `  ${local}.${sf.name} = ${builtin ? builtinInRead(builtin, sf.type) : inputs.get(inputSlotKey({ param: p.name, field: sf.name }))!};`,
        );
      }
      args.push(local);
    } else {
      const src = bareParamSource(p, inputs);
      args.push(src);
      if (direct !== undefined && src !== p.name)
        body.push(`  ${glslType(p.type)} ${local} = ${src};`);
    }
  }
  if (direct !== undefined && direct.prelude.length)
    body.push(emitBody(direct.prelude, 1, glslEs300Backend, parens));

  const value =
    direct === undefined
      ? `${impl}(${args.join(', ')})`
      : direct.ret !== undefined
        ? emitExprNeutral(direct.ret, glslEs300Backend, parens)
        : undefined;
  if (f.ret.kind === 'struct') {
    const s = structByName(structs, f.ret.name);
    const ctor = directCtorArgs(direct?.ret, f.ret.name, s.fields, outNames);
    if (ctor !== undefined) {
      s.fields.forEach((sf, i) => {
        const { builtin, location } = ioAttrOf(sf);
        const arg = emitExprNeutral(ctor[i]!, glslEs300Backend, parens);
        if (builtin) body.push(`  ${builtinOut(builtin)} = ${arg};`);
        else if (location !== undefined) body.push(`  ${outName(sf.name)} = ${arg};`);
      });
      lines.push('');
      lines.push(`void main() {\n${body.join('\n')}\n}`);
      return lines.join('\n');
    }
    const exit = direct?.ret;
    const alias = exit?.op === 'varref' && !outNames.has(exit.name) ? exit.name : undefined;
    const tmp =
      alias ??
      (direct === undefined
        ? freshLocal('_out', [
            ...outNames,
            ...inNames,
            ...globals,
            ...f.params.map((p) => p.name),
            impl,
          ])
        : freshLocal('_out', unavailable));
    if (alias === undefined) body.push(`  ${glslType(f.ret)} ${tmp} = ${value};`);
    for (const sf of s.fields) {
      const { builtin, location } = ioAttrOf(sf);
      if (builtin) body.push(`  ${builtinOut(builtin)} = ${tmp}.${sf.name};`);
      else if (location !== undefined) body.push(`  ${outName(sf.name)} = ${tmp}.${sf.name};`);
    }
  } else if (f.ret.kind === 'void') {
    if (value !== undefined) body.push(`  ${value};`);
  } else {
    const { builtin } = retIoAttrOf(f);
    body.push(builtin ? `  ${builtinOut(builtin)} = ${value};` : `  ${retName} = ${value};`);
  }
  lines.push('');
  lines.push(`void main() {\n${body.join('\n')}\n}`);

  return lines.join('\n');
}
