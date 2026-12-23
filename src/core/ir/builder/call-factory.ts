import type { ShaderType, KeyOf } from '../types.js';
import { Node, isNodeValue, type NodeLike, type ReadonlyNode } from '../node.js';
import type { FuncDecl } from '../nodes.js';
import { callFn } from '../call-fn.js';

export function makeCallFactory<R extends ShaderType>(
  name: string,
  ret: R,
  paramList: ReadonlyArray<{ name: string; type: ShaderType }>,
  declRef?: FuncDecl,
): (...args: NodeLike[]) => Node<KeyOf<R>> {
  const mk = (args: NodeLike[]): Node<KeyOf<R>> => {
    const n = callFn(declRef?.name ?? name, ret, ...args);
    if (declRef) (n.expr as { declRef?: FuncDecl }).declRef = declRef;
    return n;
  };
  const unwrap = (v: unknown): unknown =>
    v !== null && typeof v === 'object' && !isNodeValue(v) && '$' in (v as object)
      ? (v as { $: ReadonlyNode }).$
      : v;
  return (...rawArgs: NodeLike[]): Node<KeyOf<R>> => {
    const args = rawArgs.map(unwrap) as NodeLike[];
    const a0 = args[0];
    if (
      args.length === 1 &&
      a0 != null &&
      !isNodeValue(a0) &&
      typeof a0 === 'object' &&
      !Array.isArray(a0)
    ) {
      // Why: the typeof / isNodeValue / Array.isArray guards prove a0 is a named-args record, but
      // TS cannot see that through the `unwrap` map, whose args are pinned to NodeLike[].
      const obj = a0 as unknown as Record<string, NodeLike>;
      return mk(
        paramList.map((p) => {
          const v = unwrap(obj[p.name]) as NodeLike;
          return typeof v === 'number' ? new Node({ op: 'lit', type: p.type, value: v }) : v;
        }),
      );
    }
    return mk(args);
  };
}
