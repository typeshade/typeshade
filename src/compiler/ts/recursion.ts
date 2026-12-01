import ts from 'typescript';
import type { FuncDecl } from '../../core/ir/nodes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { isBuiltinId } from '../../core/builtin-ids.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan, makeDiagnostic, noteCycleMembers } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { writtenFile } from './written-context.js';

export interface RecursionNode {
  readonly name: string;
  readonly shown?: string;
  readonly decl: ts.FunctionLikeDeclarationBase;
  readonly sourceFile: ts.SourceFile;
  readonly resolve: (callee: string) => string | undefined;
  readonly filled?: readonly { readonly to: string; readonly node: ts.Node }[];
}

interface Edge {
  readonly to: string;
  readonly node: ts.Node;
  readonly sourceFile: ts.SourceFile;
}

function dottedName(expr: ts.Expression): string | undefined {
  const parts: string[] = [];
  let node: ts.Expression = expr;
  for (;;) {
    if (ts.isIdentifier(node)) {
      parts.unshift(node.text);
      return parts.join('_');
    }
    if (!ts.isPropertyAccessExpression(node)) return undefined;
    parts.unshift(node.name.text);
    node = node.expression;
  }
}

function edgesOf(fn: RecursionNode): Edge[] {
  const edges: Edge[] = [];
  const body = fn.decl.body;
  if (!body) return edges;
  const walk = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const written = dottedName(node.expression);
      const to = written === undefined ? undefined : fn.resolve(written);
      if (to !== undefined) edges.push({ to, node, sourceFile: fn.sourceFile });
    }
    ts.forEachChild(node, walk);
  };
  walk(body);
  for (const f of fn.filled ?? []) {
    edges.push({ to: f.to, node: f.node, sourceFile: fn.sourceFile });
  }
  return edges;
}

function renderCycle(names: readonly string[]): string {
  return names.map((n) => `"${n}"`).join(' -> ');
}

function cycleKey(names: readonly string[]): string {
  let best = 0;
  for (let i = 1; i < names.length; i++) if (names[i]! < names[best]!) best = i;
  return [...names.slice(best), ...names.slice(0, best)].join(' ');
}

function placeOf(node: ts.Node | undefined): readonly [string, number] | undefined {
  return node === undefined ? undefined : [writtenFile(node), node.getStart()];
}

function firstPlaced(
  found: readonly string[],
  place: (name: string) => readonly [string, number] | undefined,
): number {
  let best = 0;
  for (let i = 1; i < found.length; i++) {
    const here = place(found[i]!);
    const top = place(found[best]!);
    if (here === undefined || top === undefined) continue;
    if (here[0] < top[0] || (here[0] === top[0] && here[1] < top[1])) best = i;
  }
  return best;
}

function firstDeclaredFirst(
  found: readonly string[],
  closing: Edge,
  outgoing: ReadonlyMap<string, readonly Edge[]>,
  firstNode: ReadonlyMap<string, RecursionNode>,
): { cycle: readonly string[]; closing: Edge } {
  const best = firstPlaced(found, (n) => placeOf(firstNode.get(n)?.decl));
  if (best === 0) return { cycle: found, closing };
  const cycle = [...found.slice(best), ...found.slice(0, best)];
  const last = cycle[cycle.length - 1]!;
  const edge = (outgoing.get(last) ?? []).find((e) => e.to === cycle[0]) ?? closing;
  return { cycle, closing: edge };
}

export function checkRecursion(
  nodes: readonly RecursionNode[],
  diagnostics: TsCompilerDiagnostic[],
): void {
  const outgoing = new Map<string, Edge[]>();
  for (const n of nodes) {
    const prior = outgoing.get(n.name);
    if (prior) prior.push(...edgesOf(n));
    else outgoing.set(n.name, edgesOf(n));
  }

  const WHITE = 0;
  const GREY = 1;
  const BLACK = 2;
  const colour = new Map<string, number>();
  for (const name of outgoing.keys()) colour.set(name, WHITE);
  const stack: string[] = [];
  const reported = new Set<string>();
  const shown = new Map(nodes.map((n) => [n.name, n.shown ?? n.name] as const));
  const declOf = new Map(nodes.map((n) => [n.name, n.decl] as const));
  const firstNode = new Map<string, RecursionNode>();
  for (const n of nodes) if (!firstNode.has(n.name)) firstNode.set(n.name, n);

  const visit = (name: string): void => {
    colour.set(name, GREY);
    stack.push(name);
    for (const edge of outgoing.get(name) ?? []) {
      const state = colour.get(edge.to);
      if (state === undefined) continue;
      if (state === GREY) {
        const { cycle, closing } = firstDeclaredFirst(
          stack.slice(stack.lastIndexOf(edge.to)),
          edge,
          outgoing,
          firstNode,
        );
        const key = cycleKey(cycle);
        if (!reported.has(key)) {
          reported.add(key);
          diagnostics.push(
            noteCycleMembers(
              makeDiagnostic(
                closing.sourceFile,
                closing.node,
                `Recursive call: ${renderCycle([...cycle, cycle[0]!].map((n) => shown.get(n)!))}. WGSL has no call stack, so a function must not take part in a call cycle.`,
                TS_CODES.RECURSION,
              ),
              cycle.map((n) => declOf.get(n)),
            ),
          );
        }
        continue;
      }
      if (state === WHITE) visit(edge.to);
    }
    stack.pop();
    colour.set(name, BLACK);
  };

  for (const n of nodes) if (colour.get(n.name) === WHITE) visit(n.name);
}

export function writtenHops(nodes: readonly RecursionNode[]): Set<string> {
  const written = new Set<string>();
  for (const n of nodes) for (const e of edgesOf(n)) written.add(`${n.name} ${e.to}`);
  return written;
}

function startAtFirstDeclared(
  found: readonly string[],
  nodeOf: ReadonlyMap<string, ts.Node>,
): readonly string[] {
  const best = firstPlaced(found, (n) => placeOf(nodeOf.get(n)));
  return [...found.slice(best), ...found.slice(0, best)];
}

export function checkLoweredRecursion(
  nodes: readonly RecursionNode[],
  funcs: readonly FuncDecl[],
  shownOf: ReadonlyMap<string, string>,
  nodeOf: ReadonlyMap<string, ts.Node>,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const written = writtenHops(nodes);
  const outgoing = new Map<string, { to: string; span: SourceSpan | undefined }[]>();
  for (const f of funcs) {
    const calls: { to: string; span: SourceSpan | undefined }[] = [];
    for (const st of f.body) {
      eachStmtExpr(st, (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call' && (x.declRef !== undefined || !isBuiltinId(x.fn)))
            calls.push({ to: x.fn, span: (x as { span?: SourceSpan }).span });
        }),
      );
    }
    outgoing.set(f.name, calls);
  }
  const colour = new Map<string, 'grey' | 'black'>();
  const stack: string[] = [];
  const said = new Set<number>();
  const visit = (name: string): void => {
    colour.set(name, 'grey');
    stack.push(name);
    for (const edge of outgoing.get(name) ?? []) {
      if (!outgoing.has(edge.to)) continue;
      const state = colour.get(edge.to);
      if (state === undefined) visit(edge.to);
      if (state !== 'grey') continue;
      const members = startAtFirstDeclared(stack.slice(stack.lastIndexOf(edge.to)), nodeOf);
      const cycle = [...members, members[0]!];
      const hops = cycle.slice(1).map((to, i) => `${cycle[i]} ${to}`);
      const from = members[members.length - 1]!;
      const closing = (outgoing.get(from) ?? []).find((e) => e.to === members[0]) ?? edge;
      const at = closing.span?.start ?? -1;
      if (hops.every((h) => written.has(h)) || said.has(at)) continue;
      said.add(at);
      diagnostics.push(
        noteCycleMembers(
          diagnosticAtSpan(
            sourceFile,
            closing.span,
            nodeOf.get(from),
            `Recursive call: ${renderCycle(cycle.map((n) => shownOf.get(n) ?? n))}. ` +
              `WGSL has no call stack, so a function must not take part in a call cycle.`,
            TS_CODES.RECURSION,
          ),
          cycle.map((n) => nodeOf.get(n)),
        ),
      );
    }
    stack.pop();
    colour.set(name, 'black');
  };
  for (const f of funcs) if (!colour.has(f.name)) visit(f.name);
}
