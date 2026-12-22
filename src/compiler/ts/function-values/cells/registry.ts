// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { typeKey, u32T, type ShaderType } from '../../../../core/ir/types.js';
import { fileRunTable } from '../../source-file/run-state.js';
import { settleRequests } from './requests.js';

export interface CellKind {
  readonly type: ShaderType;
  readonly array: { readonly kind: 'array'; readonly elem: ShaderType; size: number };
  readonly arrayName: string;
  readonly topName: string;
  readonly makeName: string;
  readonly sites: Node[];
  readonly helper: FuncDecl;
}

export interface CelledName {
  readonly irName: string;
  readonly type: ShaderType;
  readonly site: Node;
  readonly existing?: boolean;
  readonly checked?: string;
}

const sanitized = (type: ShaderType): string => typeKey(type).replace(/[^A-Za-z0-9]+/g, '_');

const kinds = new Map<string, CellKind>();
const celled = new Map<string, Map<string, CelledName>>();

interface Wishes {
  known: Set<Node>;
  wanted: Set<Node>;
}
const wishes = fileRunTable<Wishes>();

function wishesOf(sourceFile: SourceFile): Wishes {
  let w = wishes.get(sourceFile);
  if (w === undefined) wishes.set(sourceFile, (w = { known: new Set(), wanted: new Set() }));
  return w;
}

export const isCelled = (sourceFile: SourceFile, key: Node): boolean =>
  wishesOf(sourceFile).known.has(key);

export function wantCell(sourceFile: SourceFile, key: Node): void {
  if (!isCelled(sourceFile, key)) wishesOf(sourceFile).wanted.add(key);
}

export function settleCells(sourceFile: SourceFile): boolean {
  const w = wishesOf(sourceFile);
  const requested = settleRequests(sourceFile);
  const changed = w.wanted.size > 0 || requested;
  for (const key of w.wanted) w.known.add(key);
  w.wanted.clear();
  kinds.clear();
  celled.clear();
  return changed;
}

export function cellKindOf(type: ShaderType): CellKind {
  const key = sanitized(type);
  let kind = kinds.get(key);
  if (kind === undefined) {
    const array = { kind: 'array' as const, elem: type, size: 1 };
    const arrayName = `cells_${key}`;
    const topName = `cells_top_${key}`;
    const makeName = `cell_new_${key}`;
    const slot = (): Expr => ({ op: 'varref', type: u32T, name: 'at' });
    const top: Expr = { op: 'varref', type: u32T, name: topName };
    const helper: FuncDecl = {
      name: makeName,
      params: [{ name: 'v', type }],
      ret: u32T,
      body: [
        { s: 'var', name: 'at', type: u32T, init: top },
        {
          s: 'assign',
          target: top,
          expr: {
            op: 'binop',
            type: u32T,
            bop: '+',
            a: top,
            b: { op: 'lit', type: u32T, value: 1 },
          },
        },
        {
          s: 'assign',
          target: {
            op: 'index',
            type,
            base: { op: 'varref', type: array, name: arrayName },
            idx: slot(),
          },
          expr: { op: 'param', type, name: 'v' },
        },
        { s: 'return', expr: slot() },
      ],
    };
    kind = { type, array, arrayName, topName, makeName, sites: [], helper };
    kinds.set(key, kind);
  }
  return kind;
}

export const cellKinds = (): readonly CellKind[] => [...kinds.values()];

export function cellRead(type: ShaderType, at: Expr): Expr {
  const kind = cellKindOf(type);
  return {
    op: 'index',
    type,
    base: { op: 'varref', type: kind.array, name: kind.arrayName },
    idx: at,
  };
}

export function newCell(type: ShaderType, init: Expr, site: Node): Expr {
  const kind = cellKindOf(type);
  kind.sites.push(site);
  return { op: 'call', type: u32T, fn: kind.makeName, args: [init] };
}

export const cellIndexName = (irName: string): string => `${irName.replace(/_+$/, '')}_cell`;

export function noteCelled(owner: string, name: CelledName): void {
  let mine = celled.get(owner);
  if (mine === undefined) celled.set(owner, (mine = new Map()));
  mine.set(name.irName, name);
}

export const celledIn = (owner: string): ReadonlyMap<string, CelledName> =>
  celled.get(owner) ?? new Map();
