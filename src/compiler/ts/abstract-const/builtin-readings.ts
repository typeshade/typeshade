import type { Expression, Node } from 'typescript/ast';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { COUNTING_BUILTINS } from './written-syntax.js';
import { sharesExactLowBits } from './exact-product.js';
import { readingsAtType } from './written-readings.js';
import {
  AGREEING,
  CONGRUENT,
  EXACT_CONGRUENT,
  INCONGRUENT,
  congruentReading,
  provenDiffering,
  READING_STEP_LIMIT,
  READINGS_PER_NODE,
  UNKNOWN,
  UNPROVEN,
  boundedReadings,
  mergedPicks,
  type Reading,
} from './reading.js';

export const VALUE_BUILTINS = new Set(['abs', 'min', 'max', 'clamp', 'sign']);

const losesOrder = (x: Reading): boolean =>
  x.incongruent === true || (x.congruent === true && x.oneValue !== true) || provenDiffering(x);

const SAME_LOW_BITS = new Set([
  'firstTrailingBit',
  'reverseBits',
  'insertBits',
  'pack4xU8',
  'pack4xI8',
  'dot4U8Packed',
  'dot4I8Packed',
]);

const READS_THE_SIGN = new Set([
  'firstLeadingBit',
  'extractBits',
  'pack4xU8Clamp',
  'pack4xI8Clamp',
]);

export function agreesAsLowered(node: Node, xs: readonly Reading[]): boolean {
  if (!xs.some((x) => x.tree)) return xs.every((x) => x.unknown !== true);
  const type = loweredTypeOf(node.getSourceFile(), node);
  const element = type?.kind === 'vec' || type?.kind === 'array' ? type.elem : type;
  const scalar =
    typeof element === 'string' ? element : element?.kind === 'scalar' ? element.scalar : undefined;
  return (scalar === 'u32' || scalar === 'i32') && readingsAtType(xs, scalar) === undefined;
}

export function bitBuiltinReadingsOf(
  callee: string,
  nodes: readonly Expression[],
  args: readonly Reading[][],
): Reading[] {
  const all = args.flat();
  if (all.some((x) => x.tree)) {
    if (all.every(congruentReading)) {
      if (COUNTING_BUILTINS.has(callee)) return [{ ...AGREEING, bound: 32 }];
      if (SAME_LOW_BITS.has(callee)) {
        return [all.every(sharesExactLowBits) ? EXACT_CONGRUENT : CONGRUENT];
      }
    }
    if (!READS_THE_SIGN.has(callee)) return [UNPROVEN];
    return args.every((xs, i) => agreesAsLowered(nodes[i]!, xs)) ? [AGREEING] : [INCONGRUENT];
  }
  return args.some((a) => a.length > 0) ? [UNKNOWN] : [];
}

export function builtinReadingsOf(
  callee: string,
  nodes: readonly Expression[],
  args: readonly Reading[][],
  tainted: () => boolean,
  readsOnlyHere: () => boolean,
  w: { steps: number },
  together: (a: Reading, b: Reading) => boolean = () => true,
): Reading[] {
  const read = args.some((a) => a.some((x) => x.tree || x.unknown === true));
  if (args.some((a) => a.length === 0)) {
    if (!read || !tainted()) return [];
    if (!args.flat().some((x) => x.tree)) return [UNKNOWN];
    const agrees = (xs: readonly Reading[], i: number): boolean =>
      agreesAsLowered(nodes[i]!, xs) || agreesAsLowered(nodes[i]!.parent, xs);
    if (args.every(agrees)) return [AGREEING];
    return args.flat().some(losesOrder) ? [INCONGRUENT] : [UNPROVEN];
  }
  const apply = (xs: readonly number[], unsigned: boolean): number => {
    const [x, y, z] = [xs[0]!, xs[1]!, xs[2]!];
    switch (callee) {
      case 'abs':
        return unsigned ? x : Math.abs(x);
      case 'sign':
        return unsigned ? (x > 0 ? 1 : 0) : Math.sign(x);
      case 'min':
        return Math.min(x, y);
      case 'max':
        return Math.max(x, y);
      default:
        return Math.min(Math.max(x, y), z);
    }
  };
  let combos: Reading[][] = [[]];
  for (const a of args) {
    combos = combos.flatMap((c) => a.map((x) => [...c, x]));
    w.steps += combos.length;
    if (combos.length > READINGS_PER_NODE * READINGS_PER_NODE || w.steps > READING_STEP_LIMIT) {
      return [UNPROVEN];
    }
  }
  const out: Reading[] = [];
  for (const c of combos) {
    if (c.some((x, i) => c.slice(i + 1).some((y) => !together(x, y)))) continue;
    let picks: (readonly [Node, string])[] | undefined = [];
    for (const x of c) picks = picks === undefined ? undefined : mergedPicks(picks, x.picks);
    if (picks === undefined) {
      if (readsOnlyHere()) continue;
      picks = [];
    }
    const tree = c.some((x) => x.tree);
    const reassigned = c.some((x) => x.reassigned) ? { reassigned: true } : {};
    if (c.some((x) => x.unknown || x.unproven || x.agreeing)) {
      const unread = c.some(losesOrder) ? INCONGRUENT : UNPROVEN;
      out.push({ ...(tree ? unread : UNKNOWN), picks });
    } else if (!tree) {
      const t = apply(
        c.map((x) => x.ts),
        false,
      );
      out.push({ u32: t, ts: t, tree: false, picks, ...reassigned });
    } else {
      const signed = c.every((x) => x.signed === true || !x.tree);
      out.push({
        ...reassigned,
        ...(signed ? { signed: true } : {}),
        u32: signed
          ? apply(
              c.map((x) => x.u32),
              false,
            ) | 0
          : apply(
              c.map((x) => x.u32 >>> 0),
              true,
            ),
        ts: apply(
          c.map((x) => x.ts),
          false,
        ),
        tree: true,
        picks,
      });
    }
  }
  return boundedReadings(out);
}
