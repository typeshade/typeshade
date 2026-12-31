// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
import { writingFunctions } from '../function-values/writing-members.js';
import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isLiteralExpression,
  isNewExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../optional.js';
import { isCopy } from '../copied-value.js';
import { forNoArgument } from '../sequence/moved.js';
import { givenObject, isNewObject } from '../new-object.js';
import { isObjectOrList } from '../object-type.js';
import type {
  BindingDecl,
  Expr,
  FuncDecl,
  ModuleDecl,
  ModuleVarDecl,
  Stmt,
} from '../../../core/ir/nodes.js';
import { type ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { fnEffectsOf, fnReads, fnWrites } from '../../../core/passes/effects.js';
import { sourceSpanOf } from '../../../core/ir/span.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  authorTypeText,
  irNameOf,
  readOnlyPhrase,
  writableRemedy,
  writeRules,
  type LoweringScope,
} from '../context.js';
import { diagnosticAtSpan, makeDiagnostic } from '../diagnostic.js';
import { shownCellName } from '../function-values/cells/cell-names.js';
import { isWholeCell } from '../function-values/cells/index-arguments.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { isInferredStorageAccess } from '../storage-access.js';
import { isArgumentName } from '../function-values/made-function.js';
import { bare as bareObject } from '../object-reference/places.js';
import { writesArgument } from '../object-reference/written.js';
import { checkPlaceWritable, TAKE_THE_OBJECT } from './statement/writable.js';
import { partAtOnce, partsReadOf, stepsOfPlace, type Steps } from './place-parts.js';
import { canRunAhead } from './hoist-order.js';
import type { Filling } from './optional-arguments.js';
import { defaultNodeOf } from './param-defaults.js';
import { refuseLostObjectWrites } from './caller-object-writes.js';
import { checkModuleCopies } from './module-copies/report.js';
import { placedReadOf } from '../written-context.js';
import { writeSentence } from '../link/plain/sentences.js';

export function writesThroughArgument(
  call: CallExpression,
  index: number,
  sourceFile: SourceFile,
): boolean {
  return writesArgument(call, index, sourceFile);
}

function bare(e: Expression): Expression {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
}

function writesItsParameter(param: FuncDecl['params'][number], shown: string): string {
  return (
    `"${shown}" writes its parameter "${param.name}", the caller's object ` +
    `(${param.name}: ${authorTypeText(param.type)})`
  );
}

export function copiedPlaceRefusal(
  param: FuncDecl['params'][number],
  shown: string,
  copy: string,
): string {
  if (isArgumentName(copy))
    return (
      `${writesItsParameter(param, shown)}, and an array method hands a copy of each element to ` +
      `a function that a name or a choice holds. Write a for loop that calls the function.`
    );
  return (
    `${writesItsParameter(param, shown)}, and "${copy}" is a parameter that holds a copy of ` +
    `its caller's value, which this function cannot hand on as a place. ${TAKE_THE_OBJECT}`
  );
}

export function lowerReferenceArgument(
  arg: Expression,
  param: FuncDecl['params'][number],
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const push = (node: Node, message: string): undefined => {
    diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.REFERENCE));
    return undefined;
  };
  const takes = writesItsParameter(param, shown);
  const place = givenObject(arg);
  if (place !== bareObject(arg)) {
    const errors = diagnostics.length;
    scope.withoutTrace(() => scope.lower.expression(arg, sourceFile, scope, diagnostics));
    if (diagnostics.length > errors) return undefined;
  }
  if (isIdentifier(place)) {
    const held = scope.resolve(place.text);
    if (held !== undefined && writeRules(held).reference === true) {
      held.capture?.byRef();
      return {
        op: held.kind === 'param' ? 'param' : 'varref',
        type: held.type,
        name: irNameOf(held),
      };
    }
  }
  const root = rootIdentifier(place);
  const alias = root === undefined ? undefined : scope.chainAlias(root);
  if (alias !== undefined && !checkPlaceWritable(alias(), place, sourceFile, scope, diagnostics))
    return undefined;
  if (root !== undefined && alias === undefined) {
    const found = scope.resolve(root.text);
    const b = found === undefined ? undefined : writeRules(found);
    if (b !== undefined && b.reference !== true && b.kind === 'param' && b.space !== 'storage') {
      return push(place, copiedPlaceRefusal(param, shown, root.text));
    }
    if (b !== undefined && !b.mutable && b.toVar !== undefined) b.toVar();
    if (b !== undefined && !b.mutable) {
      const read = b.kind === 'module' ? placedReadOf(sourceFile, root.text) : undefined;
      if (read !== undefined) return push(place, `${takes}, and ${writeSentence(read)}`);
      const shared = b.kind === 'local' && b.type.kind === 'struct';
      return push(
        place,
        shared
          ? `${takes}, and "${root.text}" is a const whose value may be one something else ` +
              `holds, which the call would change with it. Declare it with let.`
          : b.kind === 'binding'
            ? `${takes}, and "${root.text}" is ${readOnlyPhrase(b.kind)}.` +
              writableRemedy(b, sourceFile)
            : `${takes}, and "${root.text}" is ${readOnlyPhrase(b.kind)}; declare it with let.`,
      );
    }
  }
  if (
    isCallExpression(place) ||
    isNewExpression(place) ||
    isLiteralExpression(place) ||
    place.kind === SyntaxKind.TrueKeyword ||
    place.kind === SyntaxKind.FalseKeyword ||
    isBinaryExpression(place) ||
    isPrefixUnaryExpression(place) ||
    isConditionalExpression(place) ||
    isObjectLiteralExpression(place) ||
    isArrayLiteralExpression(place)
  ) {
    const object = isObjectOrList(param.type);
    if (object && !isNewObject(place, sourceFile)) {
      return push(
        place,
        `"${shown}" writes its parameter "${param.name}", and "${place.getText(sourceFile)}" ` +
          `may be an object that already has a name. Passing it on from an expression is not ` +
          `supported yet (change 0142, stage 2). Write an if that calls "${shown}" with each ` +
          `object by its name.`,
      );
    }
    if (object && canRunAhead(scope)) {
      const value = scope.lower.expression(place, sourceFile, scope, diagnostics, param.type);
      if (value === undefined) return undefined;
      if (typeKey(value.type) === typeKey(param.type)) return scope.hoistVar('_arg', value, place);
    }
    return push(
      place,
      `${takes}, and "${place.getText(sourceFile)}" is a value nothing holds, so there is no ` +
        `place to write. Keep it in a let and pass the let.`,
    );
  }
  const lowered = scope.lower.lvalue(place, sourceFile, scope, diagnostics, true);
  if (lowered === undefined) return undefined;
  const part = partIn(lowered);
  if (part !== undefined) {
    return push(
      place,
      `${takes}, and "${place.getText(sourceFile)}" is a component of the vector ` +
        `${authorTypeText(part)}, which no target takes the address of. Pass the whole ` +
        `vector, or copy the component into a let and pass the let.`,
    );
  }
  if (typeKey(lowered.type) !== typeKey(param.type)) {
    return push(
      place,
      `${takes}, and "${place.getText(sourceFile)}" is ${authorTypeText(lowered.type)}. The ` +
        `place must be of exactly the parameter's type.`,
    );
  }
  return lowered;
}

export function heldDefault(value: Expr, at: Filling): Expr | null {
  const param = at.decl.params[at.index]!;
  if (param.mode !== 'inout' || (rootOf(value) !== undefined && !isCopy(value))) return value;
  const refuse = (message: string): null => {
    at.diagnostics.push(makeDiagnostic(at.sourceFile, at.arg, message, TS_CODES.REFERENCE));
    return null;
  };
  const takes = writesItsParameter(param, at.shown);
  const written = defaultNodeOf(at.decl, at.index);
  if (
    !isCopy(value) &&
    written !== undefined &&
    written !== 'absent' &&
    !isNewObject(written, written.getSourceFile())
  )
    return refuse(
      `${takes}, and its default "${written.getText()}" may be an object that already has a ` +
        `name, which is not supported yet (change 0142, stage 2). Pass the object by its name.`,
    );
  if (canRunAhead(at.scope)) return forNoArgument(at.scope.hoistVar('_arg', value, at.arg, param));
  return refuse(
    `${takes}, and this call leaves it to its default where no statement can run before the ` +
      `call, so there is no place to write. Keep the object in a let and pass the let.`,
  );
}

function rootIdentifier(place: Expression): Identifier | undefined {
  let at = bare(place);
  while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
    at = bare(at.expression);
  }
  return isIdentifier(at) ? at : undefined;
}

function partIn(place: Expr): ShaderType | undefined {
  for (let at = place; ;) {
    if (at.op !== 'member' && at.op !== 'index') return undefined;
    const kind = at.base.type.kind;
    if (kind === 'vec' || kind === 'vec64') return at.base.type;
    at = at.base;
  }
}

function rootOf(e: Expr): string | undefined {
  for (let at = e; ;) {
    if (at.op === 'varref' || at.op === 'param') return at.name;
    if (at.op === 'member' || at.op === 'index') {
      at = at.base;
      continue;
    }
    return undefined;
  }
}

export function checkReferenceAliases(
  funcs: readonly FuncDecl[],
  bindings: readonly BindingDecl[],
  vars: readonly ModuleVarDecl[],
  shownOf: (fn: string) => string,
  fallbackOf: (fn: string) => Node | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  refuseLostObjectWrites(funcs, fallbackOf, sourceFile, diagnostics);
  checkModuleCopies(funcs, vars, shownOf, fallbackOf, sourceFile, diagnostics);
  if (!funcs.some((f) => f.params.some((p) => p.mode === 'inout'))) return;
  const module = {
    funcs,
    bindings,
    vars,
    structs: [],
    consts: [],
  } as unknown as ModuleDecl;
  const reads = fnReads(module);
  const writes = fnWrites(module);
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const moduleNames = new Set([...bindings.map((b) => b.name), ...vars.map((v) => v.name)]);
  const readOnly = new Map(
    bindings
      .filter((b) => b.access !== 'read_write' && !isInferredStorageAccess(sourceFile, b.name))
      .map((b) => [b.name, b]),
  );
  const said = new Set<string>();
  const saidOfCopies = new Set(
    diagnostics.filter((d) => d.code === TS_CODES.REFERENCE_ALIAS).map((d) => d.start),
  );
  for (const f of funcs) {
    const visit = (x: Expr): void => {
      if (x.op !== 'call') return;
      const callee = byName.get(x.fn);
      if (callee === undefined) return;
      const { outside: written, params } = fnEffectsOf(callee.name, writes);
      const touched = new Set([...(reads.get(callee.name) ?? []), ...written]);
      const refs: {
        root: string;
        writes: boolean;
        taken: boolean;
        place: Expr;
        places: Steps[];
      }[] = [];
      callee.params.forEach((p, i) => {
        const object = isObjectOrList(p.type);
        const parts = p.mode === 'inout' ? [[]] : object ? partsReadOf(callee, p.name) : [];
        if (parts.length === 0) return;
        const root = x.args[i] === undefined ? undefined : rootOf(x.args[i]!);
        if (root !== undefined)
          refs.push({
            root,
            writes: p.mode === 'inout' && params.has(i),
            places: parts.map((part) => [...stepsOfPlace(x.args[i]!), ...part]),
            taken: p.mode === 'inout',
            place: x.args[i]!,
          });
      });
      const report = (message: string, code: TsCode = TS_CODES.REFERENCE_ALIAS): void => {
        const span = sourceSpanOf(x);
        const key = `${f.name}|${String(span?.start)}|${message}`;
        if (said.has(key) || (span !== undefined && saidOfCopies.has(span.start))) return;
        said.add(key);
        diagnostics.push(diagnosticAtSpan(sourceFile, span, fallbackOf(f.name), message, code));
      };
      callee.params.forEach((p, i) => {
        const root = p.mode !== 'inout' || !x.args[i] ? undefined : rootOf(x.args[i]);
        const resource = root === undefined ? undefined : readOnly.get(root);
        if (resource === undefined) return;
        const { name, type, space } = resource;
        const held = {
          kind: 'binding',
          name,
          type,
          space,
          mutable: false,
        } as const;
        report(
          `${writesItsParameter(p, shownOf(x.fn))}, and its default is of "${name}", ` +
            `${readOnlyPhrase('binding')}.${writableRemedy(held, sourceFile)}`,
          TS_CODES.REFERENCE,
        );
      });
      const shownWriters = writingFunctions(callee, byName, sourceFile).map(shownOf);
      const reportWriters = (message: (shown: string) => string): void =>
        shownWriters.forEach((shown) => report(message(shown)));
      for (let i = 0; i < refs.length; i++) {
        for (let j = i + 1; j < refs.length; j++) {
          if (refs[i]!.root !== refs[j]!.root || !(refs[i]!.writes || refs[j]!.writes)) continue;
          if (
            refs[i]!.taken &&
            refs[j]!.taken &&
            isWholeCell(refs[i]!.place) &&
            isWholeCell(refs[j]!.place)
          )
            continue;
          const apart = refs[i]!.places.every((a) =>
            refs[j]!.places.every((b) => partAtOnce(a, b)),
          );
          if (!(refs[i]!.taken && refs[j]!.taken) && apart) continue;
          reportWriters(
            (shown) =>
              `This call hands "${shownCellName(refs[i]!.root)}" to "${shown}" twice, and "${shown}" writes one ` +
              `of the two: one object under two names inside "${shown}", which is not ` +
              `supported yet (change 0142, stage 2). Pass two variables, or give "${shown}" one ` +
              `parameter for it.`,
          );
        }
      }
      for (const r of refs) {
        if (!moduleNames.has(r.root) || !touched.has(r.root)) continue;
        if (!r.writes && !written.has(r.root)) continue;
        reportWriters(
          (shown) =>
            `This call hands "${r.root}" to "${shown}", which writes its parameter, and ` +
            `"${shown}" also reads or writes "${r.root}" by its name: one object under two ` +
            `names inside "${shown}", which is not supported yet (change 0142, stage 2). Use ` +
            `the parameter alone inside "${shown}", or the name alone.`,
        );
      }
    };
    for (const s of f.body as readonly Stmt[]) eachStmtExpr(s, (e) => eachExpr(e, visit));
  }
}
