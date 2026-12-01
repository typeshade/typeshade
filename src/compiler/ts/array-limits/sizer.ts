import { arrayT, f32T, vec2fT, vec4fT, type ShaderType } from '../../../core/ir/types.js';
import type { StructDecl } from '../../../core/ir/index.js';
import { typeLayout } from '../../../core/reflect/layout.js';

export type Structs = ReadonlyMap<string, StructDecl>;
export interface Layout {
  readonly size: number;
  readonly align: number;
}

const STAND_IN_ELEMENT: Readonly<Record<number, ShaderType>> = { 4: f32T, 8: vec2fT, 16: vec4fT };

function standIn(name: string, layout: Layout): StructDecl {
  const element = STAND_IN_ELEMENT[layout.align] ?? f32T;
  const stride = STAND_IN_ELEMENT[layout.align] === undefined ? 4 : layout.align;
  return { name, fields: [{ name: 'a', type: arrayT(element, layout.size / stride) }] };
}

function structsIn(t: ShaderType, into: string[] = []): string[] {
  if (t.kind === 'array') return structsIn(t.elem, into);
  if (t.kind === 'struct') into.push(t.name);
  return into;
}

export class Sizer {
  readonly structs: Structs;
  structsMeasured = 0;
  private readonly measured = new Map<string, boolean>();
  private readonly active = new Set<string>();
  private readonly flat = new Map<string, StructDecl>();

  constructor(structs: Structs = new Map()) {
    this.structs = structs;
  }

  layoutOf(t: ShaderType): Layout | undefined {
    if (!structsIn(t).every((name) => this.measure(name))) return undefined;
    return this.layout(t, this.flat);
  }

  private layout(t: ShaderType, structs: Structs): Layout | undefined {
    try {
      return typeLayout(t, 'std430', structs);
    } catch {
      return undefined;
    }
  }

  private measure(name: string): boolean {
    const known = this.measured.get(name);
    if (known !== undefined) return known;
    const decl = this.structs.get(name);
    if (decl === undefined || this.active.has(name)) return false;
    this.active.add(name);
    const fieldsMeasured = decl.fields.every((f) =>
      structsIn(f.type).every((n) => this.measure(n)),
    );
    this.active.delete(name);
    let layout: Layout | undefined;
    if (fieldsMeasured) {
      this.structsMeasured++;
      this.flat.set(name, decl);
      layout = this.layout({ kind: 'struct', name }, this.flat);
      this.flat.delete(name);
    }
    if (layout !== undefined) this.flat.set(name, standIn(name, layout));
    this.measured.set(name, layout !== undefined);
    return layout !== undefined;
  }
}
