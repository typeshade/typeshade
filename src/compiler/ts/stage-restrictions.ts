// Implements: Rule 8.3 (docs/language-design.md; traced in reqs/).
import type { Declaration, Node, SourceFile } from 'typescript/ast';
import type {
  BindingDecl,
  Expr,
  FuncDecl,
  ModuleVarDecl,
  Stmt,
  StructDecl,
} from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { collectLocals } from '../../core/passes/opt/expr-utils.js';
import {
  ATOMIC_INTRINSICS,
  isBarrierIntrinsic,
  SUBGROUP_INTRINSICS,
} from '../../core/intrinsics.js';
import { diagnosticAtSpan, makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { sameFile, writtenText } from './context.js';
import { calleeNamesOf } from './function-call-graph.js';
import { checkVertexReadsWritten } from './storage-access.js';
import { warnClearedReads } from './lower/optional-values/cleared-read-warning.js';
import { warnLostWrites } from './lost-writes.js';
import { declaredNameOf } from './syntax/declared-name.js';
import { writtenNameOf } from './lower/declared-function.js';
import { writtenFnName } from './joined-names/written-fn-name.js';

type RenderStage = 'vertex' | 'fragment';
export const workgroupStageMessage = (name: string, stage: RenderStage): string =>
  `"${name}" is workgroup memory, which only a compute entry has; a ${stage} entry cannot read or write it.`;
export const barrierStageMessage = (name: string, stage: RenderStage): string =>
  `${name}() belongs in a compute entry or a function it calls; a ${stage} entry has ` +
  `${name === 'textureBarrier' ? 'no workgroup whose texture writes it could order' : 'no workgroup to wait for'}.`;

type Use = Extract<Expr, { op: 'varref' | 'call' }>;

export function checkComputeOnlyUses(
  funcs: readonly FuncDecl[],
  vars: readonly ModuleVarDecl[],
  nodes: ReadonlyMap<string, Node>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const workgroup = new Set(vars.filter((v) => v.space === 'workgroup').map((v) => v.name));
  const own = new Map<FuncDecl, { uses: Use[]; calls: Set<FuncDecl> }>();
  for (const fn of funcs) {
    const locals = new Set(fn.params.map((p) => p.name));
    collectLocals(fn.body, locals);
    const uses: Use[] = [];
    const calls = new Set<FuncDecl>();
    const walk = (stmt: Stmt): void =>
      eachStmtExpr(
        stmt,
        (expr) =>
          eachExpr(expr, (e) => {
            if (e.op === 'call') {
              if (e.declRef !== undefined) calls.add(e.declRef);
              else if (isBarrierIntrinsic(e.fn)) uses.push(e);
            } else if (e.op === 'varref' && workgroup.has(e.name) && !locals.has(e.name))
              uses.push(e);
          }),
        walk,
      );
    for (const stmt of fn.body) walk(stmt);
    own.set(fn, { uses, calls });
  }
  const key = (d: TsCompilerDiagnostic): string =>
    JSON.stringify([d.fileName, d.start, d.length, d.code, d.message]);
  const reported = new Set(diagnostics.map(key));
  const at = (node: Node, start: number, end: number): Node | undefined => {
    if (node.getStart(sourceFile) === start && node.getEnd() === end) return node;
    return node.forEachChild((child) =>
      child.pos <= start && child.end >= end ? at(child, start, end) : undefined,
    );
  };
  const originNodes = new Map<Use, Node | undefined>();
  const originOf = (use: Use): Node | undefined => {
    if (!originNodes.has(use)) {
      originNodes.set(
        use,
        use.span === undefined
          ? undefined
          : at(sourceFile, use.span.start, use.span.start + use.span.length),
      );
    }
    return originNodes.get(use);
  };
  for (const entry of funcs) {
    if (entry.stage !== 'vertex' && entry.stage !== 'fragment') continue;
    const entryNode = nodes.get(entry.name);
    const seen = new Set<FuncDecl>();
    const queue = [entry];
    for (let i = 0; i < queue.length; i++) {
      const fn = queue[i]!;
      if (seen.has(fn)) continue;
      seen.add(fn);
      const record = own.get(fn);
      if (record === undefined) continue;
      for (const use of record.uses) {
        const useNode = originOf(use);
        const imported =
          useNode !== undefined && entryNode !== undefined && !sameFile(useNode, entryNode);
        const written =
          useNode !== undefined
            ? writtenText(useNode)
            : use.span === undefined
              ? use.op === 'varref'
                ? use.name
                : use.fn
              : sourceFile.text.slice(use.span.start, use.span.start + use.span.length);
        const diagnostic = diagnosticAtSpan(
          sourceFile,
          imported ? undefined : use.span,
          imported ? (declaredNameOf(entryNode) ?? entryNode) : nodes.get(fn.name),
          use.op === 'varref'
            ? workgroupStageMessage(written, entry.stage)
            : barrierStageMessage(use.fn, entry.stage),
          use.op === 'varref' ? TS_CODES.MODULE_VAR : TS_CODES.BARRIER_PLACEMENT,
        );
        const id = key(diagnostic);
        if (reported.has(id)) continue;
        reported.add(id);
        diagnostics.push(diagnostic);
      }
      queue.push(...record.calls);
    }
  }
}

const writtenName = (op: string): string =>
  op.replace(/^(texture\w+?)(CubeArray|Array|Cube|3d|Storage)$/, '$1');

export const FRAGMENT_ONLY_CALLS: ReadonlySet<string> = new Set([
  'textureSample',
  'textureSampleArray',
  'textureSampleCubeArray',
  'textureSampleCompare',
  'textureSampleCompareArray',
  'textureSampleCompareCube',
  'textureSampleBias',
  'textureSampleBiasArray',
  'textureSampleBiasCubeArray',
  'textureSampleCompareCubeArray',
  'fwidth',
  'dpdx',
  'dpdy',
  'fwidthCoarse',
  'fwidthFine',
  'dpdxCoarse',
  'dpdxFine',
  'dpdyCoarse',
  'dpdyFine',
]);

export const FRAGMENT_OR_COMPUTE_CALLS: ReadonlySet<string> = new Set([
  'textureStore',
  ...Object.keys(ATOMIC_INTRINSICS),
  ...SUBGROUP_INTRINSICS,
]);

const whyNotVertex = (op: string): string =>
  op === 'textureStore'
    ? `WGSL allows a texture write in a fragment or compute stage only.`
    : ATOMIC_NAMES.has(op)
      ? `WGSL allows an atomic built-in in a fragment or compute stage only.`
      : SUBGROUP_INTRINSICS.has(op)
        ? `WGSL allows a subgroup built-in function in a fragment or compute stage only.`
        : `A storage texture declared "read_write" must not be reached from a vertex stage at ` +
          `all, so reading or measuring one there is refused with writing it. (A "write" one ` +
          `refuses the read itself, whatever the stage.)`;

const ATOMIC_NAMES: ReadonlySet<string> = new Set(Object.keys(ATOMIC_INTRINSICS));

const touchesWritableStorage = (e: Extract<Expr, { op: 'call' }>): boolean =>
  e.args.some((a) => a.type.kind === 'storage-texture' && a.type.access !== 'read');

function stageRestrictedOpsOf(body: readonly Stmt[]): Set<string> {
  const found = new Set<string>();
  const walkStmt = (s: Stmt): void => {
    if (s.s === 'discard') found.add('discard');
    eachStmtExpr(
      s,
      (e) => {
        eachExpr(e, (x) => {
          if (x.op !== 'call' || x.declRef !== undefined) return;
          if (
            FRAGMENT_ONLY_CALLS.has(x.fn) ||
            FRAGMENT_OR_COMPUTE_CALLS.has(x.fn) ||
            touchesWritableStorage(x)
          )
            found.add(x.fn);
        });
      },
      walkStmt,
    );
  };
  for (const s of body) walkStmt(s);
  return found;
}

function checkFragmentOnlyOps(
  funcs: readonly FuncDecl[],
  nodeByName: ReadonlyMap<string, Declaration>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const shown = new Map(funcs.map((f) => [f.name, writtenFnName(sourceFile, f)]));
  const own = new Map<string, Set<string>>();
  const calls = new Map<string, Set<string>>();
  for (const f of funcs) {
    own.set(f.name, stageRestrictedOpsOf(f.body));
    calls.set(f.name, calleeNamesOf(f.body));
  }
  for (const entry of funcs) {
    if (entry.stage !== 'vertex' && entry.stage !== 'compute') continue;
    const anchor = writtenNameOf(nodeByName.get(entry.name));
    if (anchor === undefined) continue;
    const seen = new Set<string>([entry.name]);
    const queue: string[] = [entry.name];
    const reported = new Set<string>();
    while (queue.length > 0) {
      const name = queue.shift()!;
      for (const op of own.get(name) ?? []) {
        if (reported.has(op)) continue;
        const vertexOnlyRule = !FRAGMENT_ONLY_CALLS.has(op) && op !== 'discard';
        if (vertexOnlyRule && entry.stage !== 'vertex') continue;
        reported.add(op);
        const where =
          name === entry.name
            ? `"${entry.name}" is a ${entry.stage} entry`
            : `"${shown.get(name) ?? name}" is reachable from the ${entry.stage} entry "${entry.name}"`;
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            anchor,
            vertexOnlyRule
              ? `"${writtenName(op)}" is only valid in a fragment or compute shader; ${where}. ` +
                  whyNotVertex(op)
              : `"${writtenName(op)}" is only valid in a fragment shader; ${where}.`,
            TS_CODES.UNSUPPORTED,
          ),
        );
      }
      for (const callee of calls.get(name) ?? []) {
        if (seen.has(callee) || !own.has(callee)) continue;
        seen.add(callee);
        queue.push(callee);
      }
    }
  }
}

export function checkEntryStageUses(
  funcs: readonly FuncDecl[],
  vars: readonly ModuleVarDecl[],
  bindings: readonly BindingDecl[],
  structs: readonly { readonly decl: StructDecl }[],
  nodes: ReadonlyMap<string, Declaration>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  consts: readonly { readonly name: string }[],
): void {
  checkFragmentOnlyOps(funcs, nodes, sourceFile, diagnostics);
  checkVertexReadsWritten(funcs, bindings, nodes, sourceFile, diagnostics);
  checkComputeOnlyUses(funcs, vars, nodes, sourceFile, diagnostics);
  const byName = new Map(structs.map((s) => [s.decl.name, s.decl]));
  warnClearedReads(funcs, sourceFile, diagnostics);
  warnLostWrites(funcs, vars, byName, nodes, sourceFile, diagnostics, consts);
}
