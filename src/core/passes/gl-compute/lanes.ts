import type { Expr, StructDecl } from '../../ir/nodes.js';
import { f32T, f64T, i32T, u32T, type ShaderType } from '../../ir/types.js';
import { typeKey } from '../../ir/types.js';
import { splitF64 } from '../../fp64/df64-lib.js';
import { GlComputeError } from './constants.js';
import { lit, bin, call, member, index, cmp } from './expr.js';

export class Lanes {
  constructor(private readonly structs: ReadonlyMap<string, StructDecl>) {}

  count(t: ShaderType): number {
    switch (t.kind) {
      case 'scalar':
      case 'atomic':
        return 1;
      case 'f64':
        return 2;
      case 'vec':
        return t.n;
      case 'vec64':
        return 2 * t.n;
      case 'mat':
        if (t.elem === 'f64')
          throw new GlComputeError(`a ${typeKey(t)} is not supported yet in state (Rule 11.8)`);
        return t.cols * t.rows;
      case 'struct':
        return this.structs.get(t.name)!.fields.reduce((n, f) => n + this.count(f.type), 0);
      case 'array':
        if (t.size === undefined) throw new GlComputeError('a runtime-sized array in state');
        return t.size * this.count(t.elem);
      default:
        throw new GlComputeError(`a ${t.kind} is not supported yet in state (Rule 11.8)`);
    }
  }

  words(t: ShaderType, v: Expr): Expr[] {
    switch (t.kind) {
      case 'scalar':
      case 'atomic': {
        const s = t.kind === 'scalar' ? t.scalar : t.elem;
        if (s === 'u32') return [v];
        if (s === 'i32') return [call('u32', u32T, [v])];
        if (s === 'f32') return [call('bitcastU32', u32T, [v])];
        if (s === 'bool')
          return [{ op: 'select', type: u32T, cond: v, ifTrue: lit(1), ifFalse: lit(0) }];
        throw new GlComputeError(`a ${s} is not supported yet in state (Rule 11.8)`);
      }
      case 'f64': {
        const hi = call('f32', f32T, [v]);
        const lo = call('f32', f32T, [bin('-', v, call('f64', f64T, [hi]), f64T)]);
        return [call('bitcastU32', u32T, [hi]), call('bitcastU32', u32T, [lo])];
      }
      case 'vec':
        return Array.from({ length: t.n }, (_, k) =>
          this.words(
            { kind: 'scalar', scalar: t.elem },
            member(v, 'xyzw'[k]!, { kind: 'scalar', scalar: t.elem }),
          ),
        ).flat();
      case 'vec64':
        return Array.from({ length: t.n }, (_, k) =>
          this.words(f64T, member(v, 'xyzw'[k]!, f64T)),
        ).flat();
      case 'mat': {
        const col: ShaderType = { kind: 'vec', n: t.rows, elem: 'f32' };
        return Array.from({ length: t.cols }, (_, c) =>
          this.words(col, index(v, lit(c), col)),
        ).flat();
      }
      case 'struct':
        return this.structs
          .get(t.name)!
          .fields.flatMap((f) => this.words(f.type, member(v, f.name, f.type)));
      case 'array':
        return Array.from({ length: t.size! }, (_, i) =>
          this.words(t.elem, index(v, lit(i), t.elem)),
        ).flat();
      default:
        throw new GlComputeError(`a ${t.kind} is not supported yet in state (Rule 11.8)`);
    }
  }

  value(t: ShaderType, words: Expr[]): Expr {
    switch (t.kind) {
      case 'scalar':
      case 'atomic': {
        const w = words.shift()!;
        const s = t.kind === 'scalar' ? t.scalar : t.elem;
        if (s === 'u32') return w;
        if (s === 'i32') return call('i32', i32T, [w]);
        if (s === 'f32') return call('bitcastF32', f32T, [w]);
        return cmp('!=', w, lit(0));
      }
      case 'f64': {
        const hi = call('f64', f64T, [call('bitcastF32', f32T, [words.shift()!])]);
        const lo = call('f64', f64T, [call('bitcastF32', f32T, [words.shift()!])]);
        return bin('+', hi, lo, f64T);
      }
      case 'vec':
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.n }, () =>
            this.value({ kind: 'scalar', scalar: t.elem }, words),
          ),
        };
      case 'vec64':
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.n }, () => this.value(f64T, words)),
        };
      case 'mat': {
        const col: ShaderType = { kind: 'vec', n: t.rows, elem: 'f32' };
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.cols }, () => this.value(col, words)),
        };
      }
      case 'struct':
        return {
          op: 'construct',
          type: t,
          args: this.structs.get(t.name)!.fields.map((f) => this.value(f.type, words)),
        };
      case 'array':
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.size! }, () => this.value(t.elem, words)),
        };
      default:
        throw new GlComputeError(`a ${t.kind} is not supported yet in state (Rule 11.8)`);
    }
  }

  initial(t: ShaderType, init: Expr | undefined): number[] {
    const n = this.count(t);
    if (init === undefined) return new Array<number>(n).fill(0);
    const flat: (number | boolean)[] = [];
    const walk = (e: Expr): void => {
      if (e.op === 'lit') flat.push(e.value);
      else if (e.op === 'construct') e.args.forEach(walk);
      else throw new GlComputeError('a private variable whose initializer is not a literal');
    };
    walk(init);
    const view = new DataView(new ArrayBuffer(4));
    const bitsOf = (x: number): number => {
      view.setFloat32(0, x, true);
      return view.getUint32(0, true);
    };
    const scalars: string[] = [];
    const kinds = (x: ShaderType): void => {
      if (x.kind === 'scalar') scalars.push(x.scalar);
      else if (x.kind === 'f64') scalars.push('f64');
      else if (x.kind === 'vec') for (let k = 0; k < x.n; k++) scalars.push(x.elem);
      else if (x.kind === 'vec64') for (let k = 0; k < x.n; k++) scalars.push('f64');
      else if (x.kind === 'mat') for (let k = 0; k < x.cols * x.rows; k++) scalars.push('f32');
      else if (x.kind === 'struct') this.structs.get(x.name)!.fields.forEach((f) => kinds(f.type));
      else if (x.kind === 'array') for (let i = 0; i < x.size!; i++) kinds(x.elem);
    };
    kinds(t);
    const values =
      flat.length === 1 && scalars.length > 1
        ? new Array<number | boolean>(scalars.length).fill(flat[0]!)
        : flat;
    return values.flatMap((v, i) => {
      if (typeof v === 'boolean') return [v ? 1 : 0];
      if (scalars[i] === 'f64') return splitF64(v).map(bitsOf);
      if (scalars[i] === 'f32') return [bitsOf(v)];
      return [v >>> 0];
    });
  }
}
