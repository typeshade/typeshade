import { LANE_LETTERS } from '../../ir/lanes.js';
import type { Expr, StructDecl } from '../../ir/index.js';
import { f32T, u32T, vec2fT, type ShaderType } from '../../ir/types.js';
import type { ConsoleShape } from '../../console.js';

export const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
export const call = (fn: string, type: ShaderType, args: Expr[]): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});
export const member = (base: Expr, field: string, type: ShaderType): Expr => ({
  op: 'member',
  type,
  base,
  field,
});
export const index = (base: Expr, idx: Expr, type: ShaderType): Expr => ({
  op: 'index',
  type,
  base,
  idx,
});

export function wordsOfValue(e: Expr, shape: ConsoleShape): Expr[] {
  if (typeof shape === 'string') {
    switch (shape) {
      case 'u32':
        return [e];
      case 'i32':
        return [call('u32', u32T, [e])];
      case 'f32':
        return [call('bitcastU32', u32T, [e])];
      case 'bool':
        return [{ op: 'select', type: u32T, cond: e, ifTrue: lit(1), ifFalse: lit(0) }];
      case 'f64': {
        const pair = call('f64Parts', vec2fT, [e]);
        return ['x', 'y'].map((word) => call('bitcastU32', u32T, [member(pair, word, f32T)]));
      }
    }
  }
  if ('vec' in shape) {
    const elemT: ShaderType =
      shape.of === 'f64' ? { kind: 'f64' } : { kind: 'scalar', scalar: shape.of };
    return [...LANE_LETTERS]
      .slice(0, shape.vec)
      .flatMap((c) => wordsOfValue(member(e, c, elemT), shape.of));
  }
  if ('mat' in shape) {
    const [cols, rows] = shape.mat;
    const colT: ShaderType =
      shape.of === 'f64' ? { kind: 'vec64', n: rows } : { kind: 'vec', n: rows, elem: 'f32' };
    const out: Expr[] = [];
    for (let j = 0; j < cols; j++)
      out.push(...wordsOfValue(index(e, lit(j), colT), { vec: rows, of: shape.of }));
    return out;
  }
  if ('array' in shape) {
    const out: Expr[] = [];
    const elemT = (e.type as Extract<ShaderType, { kind: 'array' }>).elem;
    for (let i = 0; i < shape.n; i++)
      out.push(...wordsOfValue(index(e, lit(i), elemT), shape.array));
    return out;
  }
  const structName = (e.type as Extract<ShaderType, { kind: 'struct' }>).name;
  return shape.struct.flatMap(([name, s]) =>
    wordsOfValue(member(e, name, fieldType(s, structName, name)), s),
  );
}

export const structTable: { current: ReadonlyMap<string, StructDecl> } = { current: new Map() };
function fieldType(_s: ConsoleShape, struct: string, field: string): ShaderType {
  const f = structTable.current.get(struct)?.fields.find((x) => x.name === field);
  if (!f) throw new Error(`typeshade: console buffer: no field ${struct}.${field}`);
  return f.type;
}
