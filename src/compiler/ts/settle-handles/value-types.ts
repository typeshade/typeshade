import type { Expr, StructDecl } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import { isMemoryName } from '../../../core/passes/caller-memory.js';
import { freeName } from '../function-values/cells/index-names.js';
import { HandleTypes, type Steps } from '../lower/canonical-handles/parts.js';

export interface Inner {
  readonly step: string;
  readonly type: ShaderType;
  readonly of: (base: Expr) => Expr;
}

export interface Names {
  readonly reserved: Set<string>;
  readonly valueStructs: Map<string, StructDecl>;
}

export class ValueTypes {
  readonly made = new Map<string, StructDecl>();
  readonly taken: Set<string>;
  private readonly valueStructs: ReadonlyMap<string, StructDecl>;
  private readonly handles: HandleTypes;
  private readonly decls: ReadonlyMap<string, StructDecl>;
  private readonly structs = new Map<string, ShaderType | undefined>();

  constructor(structs: readonly StructDecl[], names: Names) {
    this.taken = new Set(names.reserved);
    this.valueStructs = names.valueStructs;
    this.handles = new HandleTypes(structs);
    this.decls = new Map(structs.map((s) => [s.name, s]));
  }

  get parts(): HandleTypes {
    return this.handles;
  }

  isHolder(t: ShaderType): boolean {
    return !isMemoryName(t) && this.handles.holds(t);
  }

  partsOf(t: ShaderType): Steps[] {
    return this.handles.partsOf(t);
  }

  countsEveryPart(t: ShaderType): boolean {
    if (!this.isHolder(t)) return true;
    if (this.partsOf(t).length === 0) return false;
    if (t.kind === 'array') return this.countsEveryPart(t.elem);
    return this.innerOf(t).every(({ type }) => this.countsEveryPart(type));
  }

  valueOf(t: ShaderType): ShaderType | undefined {
    if (isMemoryName(t)) return undefined;
    if (!this.handles.holds(t)) return t;
    if (t.kind === 'array') {
      const elem = this.valueOf(t.elem);
      return elem && { ...t, elem };
    }
    if (t.kind !== 'struct') return undefined;
    if (!this.structs.has(t.name)) this.structs.set(t.name, this.declare(this.decls.get(t.name)!));
    return this.structs.get(t.name);
  }

  innerOf(t: ShaderType): Inner[] {
    if (t.kind === 'struct')
      return this.decls.get(t.name)!.fields.map(({ name: field, type }) => ({
        step: `.${field}`,
        type,
        of: (base) => ({ op: 'member', type, base, field }),
      }));
    if (t.kind !== 'array' || t.size === undefined) return [];
    const type = t.elem;
    return Array.from({ length: t.size }, (_, value) => ({
      step: `[${String(value)}]`,
      type,
      of: (base) => ({ op: 'index', type, base, idx: { op: 'lit', type: u32T, value } }),
    }));
  }

  private declare(whole: StructDecl): ShaderType | undefined {
    const known = this.valueStructs.get(whole.name);
    if (known !== undefined) return { kind: 'struct', name: known.name };
    const fields = whole.fields.flatMap((f) => {
      const type = this.valueOf(f.type);
      return type === undefined ? [] : [{ ...f, type }];
    });
    if (fields.length === 0) return undefined;
    const name = freeName(whole.name, this.taken);
    this.made.set(whole.name, { ...whole, name, fields });
    return { kind: 'struct', name };
  }
}
