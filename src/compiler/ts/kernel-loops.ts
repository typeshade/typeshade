// Implements: Rule 8.22, its TS8070 wording (docs/language-design.md; traced in reqs/).

import { writtenLanes } from '../../core/ir/lanes.js';
import { writtenLine } from './written-context.js';
import type { SourceFile } from 'typescript/ast';
import { shownName } from '../../core/ir/marked-names.js';
import type { Expr, FuncDecl, ModuleDecl } from '../../core/ir/nodes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { sourceSpanOf } from '../../core/ir/span.js';
import {
  proveKernels,
  type LoopAccess,
  type LoopRefusal,
  type ShapeRefusal,
} from '../../core/passes/parallel-loop.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import { KERNEL_TREE } from '../../core/kernel-tree.js';
import { kernelWorkgroups } from '../../core/kernel-workgroup.js';
import { diagnosticAtSpan, makeDiagnostic } from './diagnostic.js';
import { lowerKernel } from '../../core/passes/kernel-lower.js';
import { countable } from '../../core/passes/countable.js';
import { madeArrayOf, setMadeArray } from './lower/made-array/registry.js';
import { routeOf } from './lower/made-array/route.js';

export interface KernelNames {
  readonly locals: ReadonlyMap<string, string>;
  readonly values: ReadonlyMap<string, string>;
  readonly functions: ReadonlyMap<string, string>;
}

export const kernelSourceNames = new WeakMap<FuncDecl, KernelNames>();

export const kernelStaticReadNames = new WeakMap<Expr, string>();

const NO_NAMES: KernelNames = { locals: new Map(), values: new Map(), functions: new Map() };

export function kernelLoopDiagnostics(
  m: ModuleDecl,
  sourceFileOf: (f: FuncDecl) => SourceFile,
): TsCompilerDiagnostic[] {
  const out: TsCompilerDiagnostic[] = [];
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  for (const proof of proveKernels(m)) {
    const f = byName.get(proof.fn)!;
    const names = kernelSourceNames.get(f) ?? NO_NAMES;
    const sourceFile = sourceFileOf(f);
    const w = new Wording(sourceFile, names);
    const made = madeArrayOf(f);
    if (made?.grown === true) {
      const hasGpuPlan = (): boolean =>
        !('noGpu' in lowerKernel(f, m, proof, { exactTotal: true }));
      const widen = (): boolean => made.unread !== undefined && hasGpuPlan();
      const route = routeOf(made, proof.shape === undefined && countable(proof.loops, f, widen));
      if (
        route.unread !== undefined &&
        proof.shape === undefined &&
        proof.loops.every((v) => v.ok) &&
        hasGpuPlan()
      )
        out.push(
          makeDiagnostic(
            sourceFile,
            route.unread.node,
            `${route.unread.what} reads a value the call does not know before it runs, so this ` +
              `function runs on the CPU, where the array grows as it is pushed to.`,
            TS_CODES.KERNEL_LOOP_ON_CPU,
            'warning',
          ),
        );
      setMadeArray(f, route.made);
    }
    if (proof.shape !== undefined) {
      out.push(warn(sourceFile, proof.shape.at ?? sourceSpanOf(f), w.shape(proof.shape)));
      continue;
    }
    const reducing = proof.loops.find((v) => v.ok && v.reductions.length > 0);
    if (kernelWorkgroups.has(f) && reducing !== undefined) {
      out.push(
        diagnosticAtSpan(
          sourceFile,
          sourceSpanOf(reducing.loop),
          undefined,
          `"${f.name}" has a loop that reduces, which always runs in workgroups of ${KERNEL_TREE}. Declare "${f.name}" without workgroup_size, or put the reduction in a function of its own.`,
          TS_CODES.KERNEL_WORKGROUP_REDUCES,
          'error',
        ),
      );
    }
    for (const v of proof.loops) {
      if (v.ok) continue;
      const counter = v.loop.counted?.name;
      out.push(warn(sourceFile, sourceSpanOf(v.loop), w.loop(v.refusal, counter)));
    }
  }
  return out;
}

const warn = (sf: SourceFile, span: SourceSpan | undefined, message: string) =>
  diagnosticAtSpan(sf, span, undefined, message, TS_CODES.KERNEL_LOOP_ON_CPU, 'warning');

export function describeRead(
  f: FuncDecl,
  read: { readonly first?: LoopAccess | undefined },
): { readonly text: string; readonly line?: number } | undefined {
  const { first } = read;
  if (first === undefined) return undefined;
  const words = new Wording(undefined, kernelSourceNames.get(f) ?? NO_NAMES);
  return {
    text: words.expr(first.place),
    ...(first.at !== undefined ? { line: writtenLine(first.at) + 1 } : {}),
  };
}

const COMBINE = '+= *= min max & | ^';

class Wording {
  constructor(
    private readonly sf: SourceFile | undefined,
    private readonly names: KernelNames,
  ) {}

  private line(at: SourceSpan | undefined): string {
    return at === undefined ? 'a line' : `line ${writtenLine(at) + 1}`;
  }

  private local(ir: string): string {
    return shownName(this.names.locals.get(ir) ?? ir);
  }

  private value(ir: string): string {
    return this.names.values.get(ir) ?? this.local(ir);
  }

  private fn(ir: string): string {
    return this.names.functions.get(ir) ?? ir;
  }

  private text(at: SourceSpan | undefined): string | undefined {
    if (at === undefined || this.sf === undefined) return undefined;
    return this.sf.text
      .slice(at.start, at.start + at.length)
      .replace(/\s+/g, ' ')
      .trim();
  }

  loop(r: LoopRefusal, counter: string | undefined): string {
    const why = 'This loop runs on the CPU because';
    if (r.rule === 'R6' && r.why === 'host')
      return `This loop is not a kernel: ${this.line(r.at)} calls ${this.fn(r.name)}(), which the host's shader text supplies. Call it outside the function.`;
    switch (r.rule) {
      case 'R1':
        return r.why === 'while'
          ? `${why} it is an open loop, a while or a for that is not counted, whose trip count is known only when it ends. A counted for loop runs on the GPU.`
          : `${why} "${this.text(r.at) ?? 'its step'}" does not step through a range of indices. Step by adding a constant.`;
      case 'R2':
        if (r.why === 'search')
          return `${why} ${this.line(r.at)} calls "${r.method}" with a function that has an effect: it writes outside itself, logs, calls the host or has a cast that can fail. So whether an element is read depends on the ones before it. Put the effect in a forEach or a loop of its own.`;
        return r.why === 'return'
          ? `${why} ${this.line(r.at)} returns from inside it, so whether an iteration runs depends on the ones before it. Record the result in an array and read it after the loop.`
          : `${why} ${this.line(r.at)} breaks out of it, so whether an iteration runs depends on the ones before it. Record the result in an array and read it after the loop.`;
      case 'R3':
        if (r.why === 'carried')
          return `${why} ${this.line(r.at)} writes "${this.value(r.name)}", which the next iteration reads. Declare it inside the loop, or combine it with one of ${COMBINE}.`;
        if (r.why === 'matrix-product')
          return `${why} ${this.line(r.at)} writes "${this.value(r.name)}" with a matrix product, which depends on the order of the iterations. Declare it inside the loop if each iteration starts it over.`;
        if (r.why === 'matrix-scale')
          return `${why} ${this.line(r.at)} multiplies the matrix "${this.value(r.name)}" by a number, and a kernel loop does not combine a matrix with * yet. Declare it inside the loop if each iteration starts it over.`;
        if (r.why === 'header')
          return `${why} its header, on ${this.line(r.at)}, calls a function that writes "${this.value(r.name)}". Make that call before the loop.`;
        if (r.why === 'push-mixed')
          return `${why} ${this.line(r.at)} writes "${this.local(r.name)}" in place, and the loop also pushes onto it. Push every element, or write every element in place.`;
        if (r.target.type.kind === 'storage-texture')
          return `${why} ${this.line(r.at)} stores into "${this.expr(r.target)}" at a texel two iterations can share.${r.target.type.dim === '3d' ? '' : ` ${this.texelRemedy(counter)}`}`;
        return `${why} ${this.line(r.at)} writes "${this.expr(r.target)}", an element two iterations can share. ${this.indexRemedy(counter)}`;
      case 'R4':
        if (r.why === 'reads-pushed' && r.read.type.kind === 'collection') {
          const what = r.read.type.value === undefined ? 'a Set' : 'a Map';
          return `${why} ${this.line(r.at)} reads "${this.local(r.name)}", ${what} the loop adds to, whose entries depend on the iterations before. Read it after the loop, or in a later loop that does not add to it.`;
        }
        if (r.why === 'reads-pushed') {
          return `${why} ${this.line(r.at)} reads "${this.expr(r.read)}", and "${this.local(r.name)}" is an array the loop pushes onto, whose length and elements depend on the iterations before. Read it after the loop.`;
        }
        if (r.why === 'push-result')
          return `${why} ${this.line(r.at)} uses the value push returns, the length before it, which depends on the iterations before. Call push as a statement of its own, and read the length after the loop.`;
        if (r.why === 'callee-reads')
          return `${why} ${this.line(r.at)} calls "${this.fn(r.callee)}", which reads "${this.value(r.name)}", and the other iterations write it. Read it after the loop, or read one the loop does not write.`;
        if (r.why === 'reads-written' && r.read.op === 'call')
          return `${why} ${this.line(r.at)} reads "${this.expr(r.read)}", a texel another iteration stores. Load the texel the iteration stores, or read a texture the loop does not write.`;
        if (r.why === 'reads-written')
          return `${why} ${this.line(r.at)} reads "${this.expr(r.read)}", which another iteration writes. Read from an array the loop does not write.`;
        return `${why} ${this.line(r.at)} uses the value ${r.fn} returns, which depends on the order the iterations run in. Call it as a statement of its own, and read the array after the loop.`;
      case 'R5':
        if (r.isTexel === true)
          return `${why} ${this.line(r.at)} calls "${this.fn(r.callee)}", which may store into "${this.value(r.writes)}" at a texel the call does not tell. In "${this.fn(r.callee)}", name the texture and the texel with const, or store in the loop.`;
        return `${why} ${this.line(r.at)} calls "${this.fn(r.callee)}", which writes "${this.value(r.writes)}". Return the value from "${this.fn(r.callee)}" and combine it in the loop instead.`;
      case 'R6':
        if (r.why === 'console')
          return `${why} ${this.line(r.at)} calls ${r.name}, whose lines would print in another order on the GPU. Log after the loop.`;
        if (r.why === 'barrier')
          return `${why} ${this.line(r.at)} calls ${r.name}(), and an iteration of a loop is not a workgroup. Write an @compute([…]) entry to use a barrier.`;
        return `${why} ${this.line(r.at)} reads "${this.value(r.name)}", which is workgroup memory, and an iteration of a loop is not a workgroup. Write an @compute([…]) entry to use it.`;
    }
  }

  shape(r: ShapeRefusal): string {
    if (r.why === 'host')
      return `This function is not a kernel: ${this.line(r.at)} calls a function that the host's shader text supplies, outside its loops. Call it in the code that calls the function.`;
    if (r.why === 'split')
      return `This loop runs on the CPU because ${this.line(r.at)} reads "${this.value(r.name)}", which the loop on ${this.line(r.reducedAt)} combines. Split the function: return "${this.value(r.name)}" from one kernel function and pass it to the next.`;
    const what =
      r.what !== undefined
        ? `writes "${this.local(r.what)}" outside its loops`
        : `is neither a loop nor a statement that computes a value`;
    return `This function runs on the CPU because ${this.line(r.at)} ${what}. A kernel function's body is scalar statements, then its loops, then stores into its arrays and a return: move that line into a loop, after the last loop, or into the code that calls the function.`;
  }

  private texelRemedy(counter: string | undefined): string {
    const shown = counter === undefined ? undefined : this.local(counter);
    const i = shown === undefined || shown.startsWith('_') ? 'i' : shown;
    return `Store at vec2u(${i} % W, ${i} / W), with the same W at every store to the texture.`;
  }

  private indexRemedy(counter: string | undefined): string {
    const shown = counter === undefined ? undefined : this.local(counter);
    return shown === undefined || shown.startsWith('_')
      ? 'Write at an index made from the loop counter of a counted for.'
      : `Write at an index made from "${shown}".`;
  }

  expr(e: Expr): string {
    const own = this.text(sourceSpanOf(e));
    return own ?? this.print(e, 0);
  }

  private print(e: Expr, outer: number): string {
    switch (e.op) {
      case 'lit':
        return typeof e.value === 'number' ? String(e.value) : String(e.value);
      case 'varref':
        return kernelStaticReadNames.get(e) ?? this.value(e.name);
      case 'param':
        return this.local(e.name);
      case 'constref':
        return kernelStaticReadNames.get(e) ?? this.value(e.name);
      case 'overrideref':
      case 'externref':
        return e.name;
      case 'index': {
        const at = e.idx.op === 'call' && CHECKED_INDEX.has(e.idx.fn) ? e.idx.args[1]! : e.idx;
        return `${this.print(e.base, 9)}[${this.print(at, 0)}]`;
      }
      case 'member':
        return `${this.print(e.base, 9)}${writtenLanes(e)}`;
      case 'unop':
        return `-${this.print(e.a, 8)}`;
      case 'binop': {
        const p = PRECEDENCE[e.bop] ?? 1;
        const text = `${this.print(e.a, p)} ${e.bop} ${this.print(e.b, p + 1)}`;
        return p < outer ? `(${text})` : text;
      }
      case 'call':
        if (LENGTH_BUILTINS.has(e.fn) && e.declRef === undefined && e.args.length === 1)
          return `${this.print(e.args[0]!, 9)}.length`;
        return `${e.declRef === undefined ? e.fn : this.fn(e.fn)}(${e.args.map((a) => this.print(a, 0)).join(', ')})`;
      case 'construct':
        return `${e.type.kind === 'scalar' ? e.type.scalar : 'vec'}(${e.args.map((a) => this.print(a, 0)).join(', ')})`;
      default:
        return '…';
    }
  }
}

const LENGTH_BUILTINS: ReadonlySet<string> = new Set(['arrayLength', 'pushCount']);
const CHECKED_INDEX: ReadonlySet<string> = new Set(['pushedReadAt', 'pushedStoreAt']);

const PRECEDENCE: Readonly<Record<string, number>> = {
  '*': 6,
  '/': 6,
  '%': 6,
  '+': 5,
  '-': 5,
  '<<': 4,
  '>>': 4,
  '&': 3,
  '^': 2,
  '|': 1,
};
