import type { Layout } from '../host-entry/layout-types.js';
import type { ResidentArrayState } from '../resident.js';

let tentative: (() => void)[] | undefined;

const fixedHere = new Set<ResidentArrayState>();

export function isOpenHere(state: ResidentArrayState): boolean {
  return state.open !== undefined || fixedHere.has(state);
}

export function tentatively<T>(check: () => T): T {
  const outer = tentative;
  const undo: (() => void)[] = [];
  tentative = undo;
  try {
    const r = check();
    tentative = outer;
    if (outer === undefined) fixedHere.clear();
    else outer.push(...undo);
    return r;
  } catch (e) {
    tentative = outer;
    for (const u of undo.reverse()) u();
    throw e;
  }
}

export function layoutKind(l: Layout): string | undefined {
  if (l.k === 's' || l.k === 'v') return l.t;
  if (l.k === 'm') return 'f32';
  if (l.k === 'a') return layoutKind(l.e);
  return undefined;
}

export function geometryKind(
  field: 'vertices' | 'indices',
  attributes: readonly { readonly format: string }[] | undefined,
): string | undefined {
  if (field === 'indices') return 'u32';
  const kinds = new Set(
    (attributes ?? []).map((a) =>
      a.format.startsWith('float32')
        ? 'f32'
        : a.format.startsWith('uint32')
          ? 'u32'
          : a.format.startsWith('sint32')
            ? 'i32'
            : '',
    ),
  );
  return kinds.size === 1 ? [...kinds][0] : undefined;
}

export function decide(
  state: ResidentArrayState | undefined,
  kind: string | undefined,
  at: string,
  site?: string | (() => string | undefined),
): void {
  if (state === undefined) return;
  if (kind !== 'f32' && kind !== 'i32' && kind !== 'u32' && kind !== 'f64') return;
  const fixed = state.fixed;
  if (fixed !== undefined && fixed.kind !== kind)
    throw new TypeError(
      `${at} takes a Buffer of ${kind}; this Buffer's element is ${fixed.kind}, which its first use fixed${fixed.site === undefined ? '' : ` at ${fixed.site}`} (change 0138, Amendment A12, Q10). Make another Buffer, or pass a typed array to array() to state the element.`,
    );
  const numbers = state.open;
  if (numbers === undefined) return;
  numbers.forEach((n, i) => {
    if ((kind === 'i32' || kind === 'u32') && !fitsInteger(kind, n))
      throw new TypeError(
        `${at} (${kind}): element ${i} is ${n}, which is not a whole number in the ${kind} range.`,
      );
  });
  const typed = new OPEN_CTOR[kind](numbers);
  const box =
    state.nextBox !== undefined && state.next === state.nextBox.v ? state.nextBox : undefined;
  const was = { host: state.host, next: state.next, boxed: box?.v };
  if (box !== undefined) {
    box.v = typed;
    state.next = typed;
  } else state.host = typed;
  state.open = undefined;
  state.fixed = { kind, site: typeof site === 'function' ? site() : site };
  if (tentative !== undefined) fixedHere.add(state);
  tentative?.push(() => {
    fixedHere.delete(state);
    state.host = was.host;
    state.next = was.next;
    if (box !== undefined) box.v = was.boxed!;
    state.open = numbers;
    state.fixed = undefined;
    state.fresh = 'host';
  });
}

export const ZEROED_CTOR = { f32: Float32Array, i32: Int32Array, u32: Uint32Array } as const;

const OPEN_CTOR = { ...ZEROED_CTOR, f64: Float64Array } as const;

export function fitsInteger(kind: 'i32' | 'u32', n: number): boolean {
  if (!Number.isInteger(n)) return false;
  return kind === 'i32' ? n >= -0x80000000 && n <= 0x7fffffff : n >= 0 && n <= 0xffffffff;
}
