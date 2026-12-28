import type { StructDecl, ShaderType } from '../../ir/index.js';
import { typeLayout, wgslLayout } from '../../reflect.js';
import type { CpuValue } from '../../cpu-runtime.js';
import { splitF64 } from '../../fp64/df64-lib.js';
import { columnTypeOf } from '../../ir/types/column-type.js';

const view = new DataView(new ArrayBuffer(4));
const f32Bits = (x: number): number => {
  view.setFloat32(0, x, true);
  return view.getUint32(0, true);
};
const bitsF32 = (b: number): number => {
  view.setUint32(0, b >>> 0, true);
  return view.getFloat32(0, true);
};

const PAIR: ShaderType = { kind: 'vec', n: 2, elem: 'u32' };

export class Packer {
  constructor(private readonly structs: ReadonlyMap<string, StructDecl>) {}

  stride(t: ShaderType): number {
    const { size, align } = typeLayout(t, 'std430', this.structs);
    return (Math.ceil(size / align) * align) / 4;
  }

  private columns<T>(
    t: Extract<ShaderType, { kind: 'mat' }>,
    at: number,
    of: (column: ShaderType, wordAt: number, c: number) => T,
  ): T[] {
    const column = columnTypeOf(t);
    const stride = this.stride(column);
    return Array.from({ length: t.cols }, (_, c) => of(column, at + c * stride, c));
  }

  words(t: ShaderType, v: CpuValue): number {
    if (t.kind === 'array') {
      const n = t.size ?? (v as CpuValue[]).length;
      return n * this.stride(t.elem);
    }
    if (t.kind === 'struct') {
      const decl = this.structs.get(t.name)!;
      const last = decl.fields.at(-1);
      if (last !== undefined && last.type.kind === 'array' && last.type.size === undefined) {
        const off = wgslLayout(decl, 'std430', this.structs).fields.at(-1)!.offset / 4;
        const rec = v as Record<string, CpuValue>;
        return off + this.words(last.type, rec[last.name]!);
      }
    }
    return typeLayout(t, 'std430', this.structs).size / 4;
  }

  pack(t: ShaderType, v: CpuValue, out: Uint32Array, at: number): void {
    if (t.kind === 'atomic' && t.elem === 'vec2u') return this.pack(PAIR, v, out, at);
    switch (t.kind) {
      case 'f64': {
        const [hi, lo] = splitF64(v as number);
        out[at] = f32Bits(hi);
        out[at + 1] = f32Bits(lo);
        return;
      }
      case 'vec64': {
        const plane = this.stride({ kind: 'vec', n: t.n, elem: 'f32' });
        (v as number[]).forEach((x, k) => {
          const [hi, lo] = splitF64(x);
          out[at + k] = f32Bits(hi);
          out[at + plane + k] = f32Bits(lo);
        });
        return;
      }
      case 'scalar':
      case 'atomic': {
        const s = t.kind === 'scalar' ? t.scalar : t.elem;
        out[at] = s === 'f32' ? f32Bits(v as number) : (v as number) >>> 0;
        return;
      }
      case 'vec':
        (v as number[]).forEach((x, k) =>
          this.pack({ kind: 'scalar', scalar: t.elem }, x, out, at + k),
        );
        return;
      case 'mat':
        this.columns(t, at, (column, wordAt, c) =>
          this.pack(column, (v as number[]).slice(c * t.rows, (c + 1) * t.rows), out, wordAt),
        );
        return;
      case 'struct': {
        const decl = this.structs.get(t.name)!;
        const layout = wgslLayout(decl, 'std430', this.structs);
        const rec = v as Record<string, CpuValue>;
        decl.fields.forEach((f, i) =>
          this.pack(f.type, rec[f.name]!, out, at + layout.fields[i]!.offset / 4),
        );
        return;
      }
      case 'array': {
        const st = this.stride(t.elem);
        (v as CpuValue[]).forEach((x, i) => this.pack(t.elem, x, out, at + i * st));
        return;
      }
      default:
        throw new Error(`gl-model: a ${t.kind} has no storage layout`);
    }
  }

  floats(t: ShaderType, v: CpuValue, out: Uint8Array, at: number): void {
    switch (t.kind) {
      case 'f64':
        out[at] = out[at + 1] = 1;
        return;
      case 'vec64': {
        const plane = this.stride({ kind: 'vec', n: t.n, elem: 'f32' });
        for (let k = 0; k < t.n; k++) out[at + k] = out[at + plane + k] = 1;
        return;
      }
      case 'scalar':
        if (t.scalar === 'f32') out[at] = 1;
        return;
      case 'vec':
        if (t.elem === 'f32') for (let k = 0; k < t.n; k++) out[at + k] = 1;
        return;
      case 'mat':
        this.columns(t, at, (column, wordAt) => this.floats(column, v, out, wordAt));
        return;
      case 'struct': {
        const decl = this.structs.get(t.name)!;
        const layout = wgslLayout(decl, 'std430', this.structs);
        const rec = v as Record<string, CpuValue>;
        decl.fields.forEach((f, i) =>
          this.floats(f.type, rec[f.name]!, out, at + layout.fields[i]!.offset / 4),
        );
        return;
      }
      case 'array': {
        const st = this.stride(t.elem);
        (v as CpuValue[]).forEach((x, i) => this.floats(t.elem, x, out, at + i * st));
        return;
      }
      default:
        return;
    }
  }

  unpack(t: ShaderType, words: Uint32Array, at: number, like: CpuValue): CpuValue {
    if (t.kind === 'atomic' && t.elem === 'vec2u') return this.unpack(PAIR, words, at, like);
    switch (t.kind) {
      case 'f64':
        return bitsF32(words[at]!) + bitsF32(words[at + 1]!);
      case 'vec64': {
        const plane = this.stride({ kind: 'vec', n: t.n, elem: 'f32' });
        return Array.from(
          { length: t.n },
          (_, k) => bitsF32(words[at + k]!) + bitsF32(words[at + plane + k]!),
        );
      }
      case 'scalar':
      case 'atomic': {
        const s = t.kind === 'scalar' ? t.scalar : t.elem;
        const b = words[at]!;
        return s === 'f32' ? bitsF32(b) : s === 'i32' ? b | 0 : b;
      }
      case 'vec':
        return Array.from({ length: t.n }, (_, k) =>
          this.unpack({ kind: 'scalar', scalar: t.elem }, words, at + k, 0),
        ) as CpuValue;
      case 'mat':
        return this.columns(t, at, (column, wordAt) =>
          this.unpack(column, words, wordAt, like),
        ).flat() as CpuValue;
      case 'struct': {
        const decl = this.structs.get(t.name)!;
        const layout = wgslLayout(decl, 'std430', this.structs);
        const rec = like as Record<string, CpuValue>;
        return Object.fromEntries(
          decl.fields.map((f, i) => [
            f.name,
            this.unpack(f.type, words, at + layout.fields[i]!.offset / 4, rec[f.name]!),
          ]),
        ) as CpuValue;
      }
      case 'array': {
        const st = this.stride(t.elem);
        return (like as CpuValue[]).map((x, i) =>
          this.unpack(t.elem, words, at + i * st, x),
        ) as CpuValue;
      }
      default:
        throw new Error(`gl-model: a ${t.kind} has no storage layout`);
    }
  }
}
