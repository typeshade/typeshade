import type { Expr, ModuleVarDecl } from '../../ir/index.js';
import { arrayT, u32T, type ShaderType } from '../../ir/types.js';

export const STACK_CAPACITY = 128;

export interface CycleWrite {
  readonly fn: string;
  readonly param: number;
}

export type RecursionGap =
  | { readonly kind: 'entry' }
  | { readonly kind: 'writes'; readonly writes: readonly CycleWrite[] }
  | { readonly kind: 'type'; readonly type: ShaderType['kind'] }
  | { readonly kind: 'raw' };

export class RecursionRefusal extends Error {
  constructor(
    readonly fn: string,
    readonly gap: RecursionGap,
    why: string,
  ) {
    super(`${why}, which is not supported yet (change 0163).`);
  }
}

export interface Field {
  readonly array: string;
  readonly elem: ShaderType;
}

export class Frames {
  readonly vars: ModuleVarDecl[] = [];
  readonly sp: string;
  readonly pc: string;
  readonly returnPoint: Field;

  constructor(readonly fresh: (base: string) => string) {
    this.sp = fresh('_rs_sp');
    this.pc = fresh('_rs_pc');
    this.returnPoint = this.field('_rs_at', u32T);
  }

  field(base: string, elem: ShaderType): Field {
    const array = this.fresh(base);
    this.vars.push({ name: array, space: 'private', type: arrayT(elem, STACK_CAPACITY) });
    return { array, elem };
  }

  register(base: string, type: ShaderType): string {
    const name = this.fresh(base);
    this.vars.push({ name, space: 'private', type });
    return name;
  }

  at(field: Field, index: Expr): Expr {
    return {
      op: 'index',
      type: field.elem,
      base: { op: 'varref', type: arrayT(field.elem, STACK_CAPACITY), name: field.array },
      idx: index,
    };
  }

  top(field: Field): Expr {
    return this.at(field, this.spRef());
  }

  spRef(): Expr {
    return { op: 'varref', type: u32T, name: this.sp };
  }

  pcRef(): Expr {
    return { op: 'varref', type: u32T, name: this.pc };
  }
}

const SUPPORTED = new Set(['scalar', 'f64', 'vec', 'vec64', 'mat', 'struct']);

export function framedType(fn: string, t: ShaderType): void {
  if (SUPPORTED.has(t.kind)) return;
  if (t.kind === 'array' && t.size !== undefined && framedType(fn, t.elem) === undefined) return;
  throw new RecursionRefusal(
    fn,
    { kind: 'type', type: t.kind },
    `Recursion in "${fn}" keeps a value of type ${t.kind} on the stack`,
  );
}
