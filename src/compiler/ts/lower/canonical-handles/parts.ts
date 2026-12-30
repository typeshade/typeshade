import type { StructDecl } from '../../../../core/ir/nodes.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import {
  holdsHandle,
  isMemoryName,
  structsWithHandles,
} from '../../../../core/passes/caller-memory.js';

export type Steps = readonly string[];

const EACH = '[*]';
const MOST_PARTS = 256;

export class HandleTypes {
  private readonly fields: ReadonlyMap<string, StructDecl['fields']>;
  private readonly holders: ReadonlySet<string>;

  constructor(structs: readonly StructDecl[]) {
    this.fields = new Map(structs.map((s) => [s.name, s.fields]));
    this.holders = structsWithHandles(structs);
  }

  holds(t: ShaderType): boolean {
    return isMemoryName(t) || holdsHandle(t, this.holders);
  }

  partsOf(t: ShaderType): Steps[] {
    if (isMemoryName(t)) return [[]];
    if (!this.holds(t)) return [];
    const under = (step: string, part: ShaderType): Steps[] =>
      this.partsOf(part).map((steps) => [step, ...steps]);
    if (t.kind === 'struct')
      return this.fields.get(t.name)!.flatMap((f) => under(`.${f.name}`, f.type));
    if (t.kind !== 'array' || t.size === undefined || t.size > MOST_PARTS) return [];
    return Array.from({ length: t.size }, (_, i) => under(`[${String(i)}]`, t.elem)).flat();
  }

  givenTo(e: Expr & { op: 'construct' }, step: string): readonly (Expr | undefined)[] {
    if (e.type.kind === 'struct')
      return [e.args[this.fields.get(e.type.name)!.findIndex((f) => `.${f.name}` === step)]];
    return step === EACH ? e.args : [e.args[Number(step.slice(1, -1))]];
  }
}

export const stepOf = (e: Expr & { op: 'member' | 'index' }): string => {
  if (e.op === 'member') return `.${e.field}`;
  return e.idx.op === 'lit' ? `[${String(e.idx.value)}]` : EACH;
};

export const isUnder = (place: Steps, part: Steps): boolean =>
  place.length <= part.length && place.every((step, i) => step === EACH || step === part[i]);
