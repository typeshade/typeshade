// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, StructDecl } from '../../../../core/ir/nodes.js';
import { typeKey, u32T, type ShaderType } from '../../../../core/ir/types.js';
import { fileRunTable } from '../../source-file/run-state.js';
import { settleRequests, type Holder } from './requests.js';

export interface CellKind {
  readonly type: ShaderType;
  readonly array: { readonly kind: 'array'; readonly elem: ShaderType; size: number };
  readonly arrayName: string;
  readonly topName: string;
  readonly makeName: string;
  readonly sites: Node[];
  readonly helper: FuncDecl;
  readonly box?: StructDecl;
}

export interface CelledName {
  readonly irName: string;
  readonly type: ShaderType;
  readonly site: Node;
  readonly existing?: boolean;
  readonly checked?: Holder;
}

const kinds = new Map<string, CellKind>();
const makers = new Set<string>();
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
  forgetCells();
  return changed;
}

export function forgetCells(): void {
  kinds.clear();
  makers.clear();
  celled.clear();
}

function element(box: StructDecl | undefined, type: ShaderType, base: Expr, idx: Expr): Expr {
  if (box === undefined) return { op: 'index', type, base, idx };
  const held: Expr = { op: 'index', type: { kind: 'struct', name: box.name }, base, idx };
  return { op: 'member', type, base: held, field: 'v' };
}

export function cellKindOf(type: ShaderType): CellKind {
  const key = typeKey(type);
  let kind = kinds.get(key);
  if (kind === undefined) {
    const box: StructDecl | undefined =
      type.kind === 'array'
        ? { name: `#cell_box:${key}`, fields: [{ name: 'v', type }] }
        : undefined;
    const elem: ShaderType = box === undefined ? type : { kind: 'struct', name: box.name };
    const array = { kind: 'array' as const, elem, size: 1 };
    const arrayName = `#cells:${key}`;
    const topName = `#cells_top:${key}`;
    const makeName = `#cell_new:${key}`;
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
          target: element(box, type, { op: 'varref', type: array, name: arrayName }, slot()),
          expr: { op: 'param', type, name: 'v' },
        },
        { s: 'return', expr: slot() },
      ],
    };
    kind = {
      type,
      array,
      arrayName,
      topName,
      makeName,
      sites: [],
      helper,
      ...(box === undefined ? {} : { box }),
    };
    kinds.set(key, kind);
    makers.add(makeName);
  }
  return kind;
}

export const isCellMaker = (fn: string): boolean => makers.has(fn);

export const cellKinds = (): readonly CellKind[] => [...kinds.values()];

export const isCellArray = (name: string): boolean =>
  cellKinds().some((kind) => kind.arrayName === name);

export function cellRead(type: ShaderType, at: Expr): Expr {
  const kind = cellKindOf(type);
  return element(kind.box, type, { op: 'varref', type: kind.array, name: kind.arrayName }, at);
}

export function newCell(type: ShaderType, init: Expr, site: Node): Expr {
  const kind = cellKindOf(type);
  kind.sites.push(site);
  return { op: 'call', type: u32T, fn: kind.makeName, args: [init] };
}

export function noteCelled(owner: string, name: CelledName): void {
  let mine = celled.get(owner);
  if (mine === undefined) celled.set(owner, (mine = new Map()));
  const held = mine.get(name.irName);
  if (held?.existing === true && held.site === name.site) return;
  mine.set(name.irName, name);
}

export const celledIn = (owner: string): ReadonlyMap<string, CelledName> =>
  celled.get(owner) ?? new Map();
