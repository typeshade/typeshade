import type { Node, VariableDeclaration } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';

export type MadeShare = 'every' | 'unwritten';

export interface MadeSource {
  readonly param: string;
  readonly path: readonly string[];
}

export interface GrownLoop {
  readonly low: Expr;
  readonly high: Expr;
  readonly inclusive: boolean;
  readonly step: number;
}

export interface GrownTerm extends GrownLoop {
  readonly pushes: number;
  readonly inner?: readonly GrownLoop[];
  readonly when?: Expr;
}

export interface UnreadLoop {
  readonly what: string;
  readonly node: Node;
}

export interface MadeArray {
  readonly param: string;
  readonly count: string;
  readonly shown: string;
  readonly element: ShaderType;
  readonly length?: Expr;
  readonly capacity?: readonly GrownTerm[];
  readonly fill?: Expr;
  readonly grown?: true;
  readonly counted?: true;
  readonly growing?: true;
  readonly open?: true;
  readonly unread?: UnreadLoop;
  readonly share?: MadeShare;
  readonly written?: string;
  readonly fillFrom?: MadeSource;
  readonly prelude: readonly Stmt[];
  readonly form: string;
  readonly lengthText: string;
}

export interface MadeLowering {
  readonly decl: VariableDeclaration;
  readonly param: string;
  readonly element: ShaderType;
  readonly length: Expr;
  readonly fill?: Expr;
  readonly lengthNode: Node;
  readonly fillNode?: Node;
  readonly grown?: true;
  readonly pushedOne?: true;
  readonly form: string;
  readonly lengthText: string;
}

const saidOnce = new WeakMap<FuncDecl, Node[]>();

export function sayOnceAt(fn: FuncDecl, node: Node): void {
  saidOnce.set(fn, [...(saidOnce.get(fn) ?? []), node]);
}

export function nodesSaidOnce(fn: FuncDecl): readonly Node[] {
  return saidOnce.get(fn) ?? [];
}

const candidates = new WeakMap<FuncDecl, VariableDeclaration>();
const lowerings = new WeakMap<FuncDecl, MadeLowering>();
const settled = new WeakMap<FuncDecl, MadeArray>();

export function setMadeCandidate(fn: FuncDecl, decl: VariableDeclaration): void {
  candidates.set(fn, decl);
}

export function madeCandidateOf(fn: FuncDecl | undefined): VariableDeclaration | undefined {
  return fn === undefined ? undefined : candidates.get(fn);
}

export function setMadeLowering(fn: FuncDecl, lowering: MadeLowering): void {
  lowerings.set(fn, lowering);
}

export function madeLoweringOf(fn: FuncDecl): MadeLowering | undefined {
  return lowerings.get(fn);
}

export function setMadeArray(fn: FuncDecl, made: MadeArray): void {
  settled.set(fn, made);
}

export function madeArrayOf(fn: FuncDecl): MadeArray | undefined {
  return settled.get(fn);
}
