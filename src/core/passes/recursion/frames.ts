import type { Expr, ModuleVarDecl, StructDecl } from '../../ir/index.js';
import { compilerStruct } from '../../ir/compiler-structs.js';
import { arrayT, typeKey, u32T, type ShaderType } from '../../ir/types.js';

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

const HELD = 'v';

export class ArrayBoxes {
  private readonly byType = new Map<string, StructDecl>();

  constructor(private readonly fresh: (base: string) => string) {}

  boxOf(held: ShaderType): ShaderType | undefined {
    if (held.kind !== 'array') return undefined;
    const key = typeKey(held);
    let box = this.byType.get(key);
    if (box === undefined) {
      const name = this.fresh(`_rs_box_${key.match(/[A-Za-z0-9]+/g)!.join('_')}`);
      box = compilerStruct({ name, fields: [{ name: HELD, type: held }] });
      this.byType.set(key, box);
    }
    return { kind: 'struct', name: box.name };
  }

  decls(): StructDecl[] {
    return [...this.byType.values()];
  }
}

export class Frames {
  readonly vars: ModuleVarDecl[] = [];
  readonly sp: string;
  readonly pc: string;
  readonly returnPoint: Field;

  constructor(
    readonly fresh: (base: string) => string,
    private readonly boxes: ArrayBoxes,
  ) {
    this.sp = fresh('_rs_sp');
    this.pc = fresh('_rs_pc');
    this.returnPoint = this.field('_rs_at', u32T);
  }

  field(base: string, elem: ShaderType): Field {
    const array = this.fresh(base);
    this.vars.push({ name: array, space: 'private', type: this.stackOf(elem) });
    return { array, elem };
  }

  register(base: string, type: ShaderType): string {
    const name = this.fresh(base);
    this.vars.push({ name, space: 'private', type });
    return name;
  }

  private stackOf(elem: ShaderType): ShaderType {
    return arrayT(this.boxes.boxOf(elem) ?? elem, STACK_CAPACITY);
  }

  at(field: Field, idx: Expr): Expr {
    const box = this.boxes.boxOf(field.elem);
    const base: Expr = { op: 'varref', type: this.stackOf(field.elem), name: field.array };
    const slot: Expr = { op: 'index', type: box ?? field.elem, base, idx };
    return box === undefined ? slot : { op: 'member', type: field.elem, base: slot, field: HELD };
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
