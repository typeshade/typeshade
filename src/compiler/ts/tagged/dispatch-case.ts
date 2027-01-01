import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { structT, type ShaderType } from '../../../core/ir/types.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { shownParamName } from '../lower/function-signature/pattern-parameter.js';
import { defaultInScope } from '../lower/default-readers.js';
import { inKeysOf } from '../key-convert.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { givenOrDefault, takesAnother } from './absent-arguments.js';
import { lowerFromTagged } from './convert.js';
import { declaredFieldsOf } from './hierarchy.js';

export interface Target {
  readonly cls: string;
  readonly tag: number;
  readonly decl: FuncDecl;
}

export interface DispatchShape {
  readonly base: string;
  readonly params: FuncDecl['params'];
  readonly absent: ReadonlySet<number>;
  readonly given: number;
  readonly needs: (i: number) => void;
  readonly ret: ShaderType;
  readonly node: Node;
  readonly sourceFile: SourceFile;
  readonly scope: LoweringScope;
}

export type Case = { readonly body: Stmt[] } | { readonly unlike: string };

function writeBack(
  base: string,
  cls: string,
  scope: LoweringScope,
  selfName: string,
  tmp: string,
): Stmt[] {
  const self = structT(base);
  const own = structT(cls);
  const structs = scope.classOrigins();
  const from = structs.find((s) => s.decl.name === cls);
  const to = structs.find((s) => s.decl.name === base);
  return (from === undefined ? [] : declaredFieldsOf(from)).map((f) => {
    const hit = to?.unionFields?.find((u) => u.cls === cls && u.field === f.name);
    return {
      s: 'assign',
      target: {
        op: 'member',
        type: f.type,
        field: hit?.name ?? f.name,
        base: { op: 'varref', type: self, name: selfName },
      },
      expr: {
        op: 'member',
        type: f.type,
        field: f.name,
        base: { op: 'varref', type: own, name: tmp },
      },
    } as Stmt;
  });
}

function argumentsFor(t: Target, shape: DispatchShape): Expr[] | { readonly unlike: string } {
  const { params, node, scope, sourceFile } = shape;
  const args: Expr[] = [];
  for (const [i, want] of t.decl.params.entries()) {
    if (i === 0) continue;
    const given = params[i];
    if (given === undefined) {
      const value = defaultInScope(t.decl, i, scope, params);
      if (value === undefined) return { unlike: `takes more arguments` };
      args.push(value);
      continue;
    }
    if (given.mode !== want.mode)
      return { unlike: `writes its argument "${shownParamName(want)}"` };
    if (shape.absent.has(i)) {
      const value = givenOrDefault(
        t.decl,
        i,
        given,
        node,
        scope,
        sourceFile,
        i > shape.given ? undefined : shape.needs,
      );
      if ('unlike' in value) return value;
      args.push(value);
      continue;
    }
    const held = readonlyClassUpcast(
      { op: 'param', name: given.name, type: given.type },
      want.type,
      node,
      scope,
      sourceFile,
      'any',
    );
    const value = inKeysOf(held, want.type, scope);
    if (value === undefined || (given.mode === 'inout' && value !== held))
      return { unlike: takesAnother(want) };
    args.push(value);
  }
  return args;
}

export function caseFor(t: Target, shape: DispatchShape): Case | undefined {
  const { base, params, ret, node, scope, sourceFile } = shape;
  const self = structT(base);
  const inout = params[0]!.mode === 'inout';
  const returns = typeKey(ret) !== 'void';
  const targetInout = t.decl.params[0]?.mode === 'inout';
  if (targetInout && !inout) return { unlike: `changes its object` };
  const rest = argumentsFor(t, shape);
  if ('unlike' in rest) return rest;
  const selfName = params[0]!.name;
  const thisArg: Expr = inout
    ? { op: 'varref', type: self, name: selfName }
    : { op: 'param', name: selfName, type: self };
  const call = (receiver: Expr): Expr => ({
    op: 'call',
    type: t.decl.ret,
    fn: t.decl.name,
    declRef: t.decl,
    args: [receiver, ...rest],
  });
  const result = (value: Expr): Expr | undefined =>
    inKeysOf(readonlyClassUpcast(value, ret, node, scope, sourceFile), ret, scope);
  const finish = (c: Expr): Stmt =>
    returns ? { s: 'return', expr: result(c)! } : { s: 'call', expr: c };
  if (returns && result(call(thisArg)) === undefined)
    return { unlike: `gives back ${authorTypeText(t.decl.ret)}` };
  if (t.cls === base) return { body: [finish(call(thisArg))] };
  const lifted = lowerFromTagged(thisArg, base, t.cls, scope);
  if (lifted === undefined) return undefined;
  if (!targetInout) return { body: [finish(call(lifted))] };
  const tmp = `${selfName}_as_${t.cls}`;
  const own = structT(t.cls);
  const tmpRef: Expr = { op: 'varref', type: own, name: tmp };
  const back = writeBack(base, t.cls, scope, selfName, tmp);
  const run: Stmt[] = [{ s: 'var', name: tmp, type: own, init: lifted }];
  if (!returns) return { body: [...run, { s: 'call', expr: call(tmpRef) }, ...back] };
  const held: Expr = { op: 'varref', type: ret, name: `${tmp}_result` };
  run.push({ s: 'var', name: held.name, type: ret, init: result(call(tmpRef))! }, ...back);
  return { body: [...run, { s: 'return', expr: held }] };
}
